using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ProtoMonitor.Component.Config
{
    /// <summary>
    /// The optional JSON file that the programs of a system share: the broker, its exchanges, and the address of each
    /// message. An example is examples/rabbitmq-csharp/RmqConfiguration.json in proto-icd. Numbers and true or false
    /// can also be text. Unknown parts are ignored.
    ///
    /// The part "Queues" is not read on purpose: those queues belong to other programs, and a second receiver would
    /// take their messages.
    /// </summary>
    public sealed class RmqConfiguration
    {
        private static readonly JsonSerializerOptions Options = new()
        {
            AllowTrailingCommas = true,
            NumberHandling = JsonNumberHandling.AllowReadingFromString,
            ReadCommentHandling = JsonCommentHandling.Skip,
            Converters = { new TextOrBoolean() },
        };

        public string HostName { get; set; }
        public int? Port { get; set; }
        public string VirtualHost { get; set; }
        public string Username { get; set; }
        public string Password { get; set; }
        public RmqRecovery AdditionalConfiguration { get; set; }

        [JsonPropertyName("RabbitMQComponentsDefinition")]
        public RmqComponents Components { get; set; }

        /// <summary>
        /// Reads the file. RMQ_HOSTNAME, RMQ_USERNAME and RMQ_PASSWORD replace its values if they are set. Without a
        /// path, the configuration is empty. Throws <see cref="InvalidDataException"/>, with a text for the user.
        /// </summary>
        public static RmqConfiguration Load(string path)
        {
            if (string.IsNullOrWhiteSpace(path)) return new RmqConfiguration().Complete();

            RmqConfiguration file;
            try
            {
                file = (JsonSerializer.Deserialize<RmqConfiguration>(File.ReadAllText(path), Options)
                        ?? throw new JsonException("The file is empty.")).Complete();
                file.Check();
            }
            catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException or InvalidDataException)
            {
                throw new InvalidDataException($"The RabbitMQ configuration {path} cannot be used. {ex.Message}", ex);
            }

            file.HostName = Environment.GetEnvironmentVariable("RMQ_HOSTNAME") ?? file.HostName;
            file.Username = Environment.GetEnvironmentVariable("RMQ_USERNAME") ?? file.Username;
            file.Password = Environment.GetEnvironmentVariable("RMQ_PASSWORD") ?? file.Password;
            return file;
        }

        private RmqConfiguration Complete()
        {
            AdditionalConfiguration ??= new RmqRecovery();
            Components ??= new RmqComponents();
            Components.Exchanges ??= new List<RmqExchange>();
            Components.Messages ??= new List<RmqMessage>();
            return this;
        }

        private void Check()
        {
            if (Components.Exchanges.Any(e => string.IsNullOrEmpty(e?.Name)))
                throw new InvalidDataException("An entry in \"Exchanges\" has no \"Name\".");
            if (Components.Messages.Any(m => string.IsNullOrEmpty(m?.Type) || string.IsNullOrEmpty(m.ExchangeName)))
                throw new InvalidDataException("An entry in \"Messages\" has no \"Type\" or no \"ExchangeName\".");

            var missing = Components.Messages.FirstOrDefault(m => Components.Exchanges.All(e => e.Name != m.ExchangeName));
            if (missing != null)
                throw new InvalidDataException($"The exchange \"{missing.ExchangeName}\" of {missing.Type} is not in \"Exchanges\".");

            var twice = Components.Messages.GroupBy(m => m.Type).FirstOrDefault(g => g.Count() > 1);
            if (twice != null)
                throw new InvalidDataException($"The message {twice.Key} is more than once in \"Messages\".");
        }

        private sealed class TextOrBoolean : JsonConverter<bool>
        {
            public override bool Read(ref Utf8JsonReader reader, Type type, JsonSerializerOptions options) => reader.TokenType switch
            {
                JsonTokenType.True => true,
                JsonTokenType.False => false,
                JsonTokenType.String when bool.TryParse(reader.GetString(), out var value) => value,
                _ => throw new JsonException(), // System.Text.Json adds the path
            };

            public override void Write(Utf8JsonWriter writer, bool value, JsonSerializerOptions options) => writer.WriteBooleanValue(value);
        }
    }

    public sealed class RmqRecovery
    {
        public bool UseRecovery { get; set; } = true;
        public int SleepBeforePerformingRecoveryInMilliseconds { get; set; } = 5000;
    }

    public sealed class RmqComponents
    {
        public List<RmqExchange> Exchanges { get; set; }
        public List<RmqMessage> Messages { get; set; }
    }

    /// <summary>The monitor never creates an exchange, so it needs only the name.</summary>
    public sealed class RmqExchange
    {
        public string Name { get; set; }
    }

    public sealed class RmqMessage
    {
        /// <summary>Full name in the ICD, e.g. "oven.v1.OvenReading".</summary>
        public string Type { get; set; }

        public string ExchangeName { get; set; }
        public string RoutingKey { get; set; } = "";
    }
}
