using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using Google.Protobuf;
using Google.Protobuf.Reflection;
using ProtoMonitor.Component.Config;

namespace ProtoMonitor.Component.Proto
{
    /// <summary>A message that is sent on its own, with its address on the broker.</summary>
    public class IcdMessage
    {
        /// <summary>Name in the UI: the message name, or the full name if two packages use the same one.</summary>
        public string Name { get; set; }

        /// <summary>Proto package without its version, e.g. "oven".</summary>
        public string Category { get; set; }

        public string Exchange { get; set; }

        /// <summary>Can contain the wildcards of a topic exchange, * and #.</summary>
        public string RoutingKey { get; set; }

        public MessageDescriptor Descriptor { get; set; }
    }

    public interface IProtoTypeRegistry
    {
        /// <summary>Every message that is sent on its own. Structures are not included.</summary>
        IReadOnlyCollection<IcdMessage> Messages { get; }

        /// <summary>Name of the ICD package, or null if no ICD is loaded.</summary>
        string IcdName { get; }

        string IcdVersion { get; }

        IcdMetadata Metadata { get; }

        IcdMessage Find(string name);

        /// <summary>Finds the ICD message for received traffic. Returns null and the reason if there is none.</summary>
        IcdMessage Resolve(string exchange, string routingKey, string amqpType, out string reason);

        /// <summary>Decodes a body to proto JSON.</summary>
        string Decode(IcdMessage message, ReadOnlyMemory<byte> body);
    }

    /// <summary>
    /// The messages of the loaded ICD. A message that is sent on its own is listed (see IcdMetadata).
    /// Any other is a structure: it appears only inside the messages that use it.
    /// </summary>
    public class ProtoTypeRegistry : IProtoTypeRegistry
    {
        private const int MaxCachedAddresses = 10000;

        private readonly Dictionary<string, IcdMessage> _byName = new(StringComparer.Ordinal);
        private readonly HashSet<string> _structures = new(StringComparer.Ordinal);
        private readonly ConcurrentDictionary<(string, string), List<IcdMessage>> _byAddress = new();
        private readonly ILookup<(string, string), string> _configured;
        private readonly JsonFormatter _json;

        public ProtoTypeRegistry(IcdPackage package, RmqConfiguration configuration = null)
        {
            _configured = (configuration?.Components.Messages ?? new List<RmqMessage>())
                .ToLookup(m => (m.ExchangeName, m.RoutingKey ?? ""), m => m.Type);
            var files = package?.Files ?? Array.Empty<FileDescriptor>();
            IcdName = package?.Name;
            IcdVersion = package?.Version;
            Metadata = new IcdMetadata(package);

            // Field names as in the .proto files, and also fields with a zero value, which are not on the wire.
            _json = new JsonFormatter(JsonFormatter.Settings.Default
                .WithPreserveProtoFieldNames(true)
                .WithFormatDefaultValues(true)
                .WithTypeRegistry(TypeRegistry.FromFiles(files)));

            var all = files.SelectMany(f => f.MessageTypes).SelectMany(WithNested).ToList();
            var sent = all.Where(Metadata.IsSent).ToList();
            foreach (var d in all.Except(sent))
            {
                _structures.Add(d.Name);
                _structures.Add(d.FullName);
            }

            foreach (var group in sent.GroupBy(d => d.Name, StringComparer.Ordinal))
            {
                var unique = group.Count() == 1;
                foreach (var d in group)
                {
                    var (exchange, routingKey) = Metadata.Address(d);
                    var message = new IcdMessage
                    {
                        Name = unique ? d.Name : d.FullName,
                        Category = Regex.Replace(d.File.Package, @"\.v[0-9]\w*$", ""),
                        Exchange = exchange,
                        RoutingKey = routingKey,
                        Descriptor = d,
                    };
                    _byName[message.Name] = message;
                    _byName[d.FullName] = message;
                }
            }

            Messages = _byName.Values.Distinct().ToList();
        }

        public IReadOnlyCollection<IcdMessage> Messages { get; }
        public string IcdName { get; }
        public string IcdVersion { get; }
        public IcdMetadata Metadata { get; }

        public IcdMessage Find(string name) =>
            name != null && _byName.TryGetValue(name, out var message) ? message : null;

        /// <summary>
        /// Protocol Buffers does not write the type of a message into its body, so it must come from outside:
        /// 1. the AMQP property "type", if the sender sets it to the name of the message
        /// 2. without it, the address in the shared JSON file, if only one entry has it
        /// 3. the address in an ICD of proto-icd 0.5.0 or older
        /// 4. the last part of the routing key, if it is the name of a message
        /// </summary>
        public IcdMessage Resolve(string exchange, string routingKey, string amqpType, out string reason)
        {
            exchange ??= "";
            routingKey ??= "";
            reason = null;

            // Also accepts the form of google.protobuf.Any: type.googleapis.com/oven.v1.OvenReading
            var typeName = amqpType?.Substring(amqpType.LastIndexOf('/') + 1);
            var byType = Find(typeName);
            if (byType != null) return byType;

            var configured = string.IsNullOrEmpty(typeName) ? _configured[(exchange, routingKey)].ToList() : new List<string>();
            if (configured.Count == 1 && Find(configured[0]) is { } byConfiguration) return byConfiguration;

            if (_byAddress.Count > MaxCachedAddresses) _byAddress.Clear();
            var byAddress = _byAddress.GetOrAdd((exchange, routingKey), a => MatchAddress(a.Item1, a.Item2));
            if (byAddress.Count == 1) return byAddress[0];

            var byKey = Find(routingKey.Substring(routingKey.LastIndexOf('.') + 1));
            if (byKey != null) return byKey;

            var several = configured.Count > 1 ? configured : byAddress.Select(m => m.Name).ToList();
            reason = several.Count > 1
                ? $"Several messages use this address: {string.Join(", ", several)}. " +
                  "The sender must set the AMQP property \"type\" to the name of the message."
                : IcdName == null
                    ? "No ICD is loaded."
                    : typeName != null && _structures.Contains(typeName)
                        ? $"{typeName} is a structure in the ICD. It is not marked as a message that is sent."
                        : configured.Count == 1
                            ? $"{configured[0]} is in the RabbitMQ configuration, but not in the ICD."
                            : $"No message has the exchange \"{exchange}\" and the routing key \"{routingKey}\", and the AMQP property \"type\" names no message of the ICD.";
            return null;
        }

        public string Decode(IcdMessage message, ReadOnlyMemory<byte> body) =>
            _json.Format(message.Descriptor.Parser.ParseFrom(body.Span));

        /// <summary>Returns the best matches: an exact address, then wildcards, then an ICD address without a key.</summary>
        private List<IcdMessage> MatchAddress(string exchange, string routingKey)
        {
            return Messages
                .Select(m => (message: m, rank: Rank(m, exchange, routingKey)))
                .Where(x => x.rank > 0)
                .GroupBy(x => x.rank, x => x.message)
                .OrderByDescending(g => g.Key)
                .FirstOrDefault()?.ToList() ?? new List<IcdMessage>();
        }

        private static int Rank(IcdMessage message, string exchange, string routingKey)
        {
            if (message.Exchange == "" && message.RoutingKey == "") return 0; // the ICD defines no address
            if (message.Exchange != "" && message.Exchange != exchange) return 0;

            var rank = message.RoutingKey == routingKey ? 3
                : message.RoutingKey == "" ? 1
                : TopicMatches(message.RoutingKey.Split('.'), 0, routingKey.Split('.'), 0) ? 2
                : 0;
            // An ICD address that names the exchange is better than one that does not.
            return rank == 0 ? 0 : rank * 2 + (message.Exchange != "" ? 1 : 0);
        }

        /// <summary>The rules of a topic exchange: * is exactly one word, # is any number of words.</summary>
        private static bool TopicMatches(string[] pattern, int p, string[] key, int k)
        {
            if (p == pattern.Length) return k == key.Length;
            if (pattern[p] == "#")
                return TopicMatches(pattern, p + 1, key, k) || (k < key.Length && TopicMatches(pattern, p, key, k + 1));
            return k < key.Length && (pattern[p] == "*" || pattern[p] == key[k]) && TopicMatches(pattern, p + 1, key, k + 1);
        }

        private static IEnumerable<MessageDescriptor> WithNested(MessageDescriptor message) =>
            message.NestedTypes.SelectMany(WithNested).Prepend(message);
    }
}
