using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Reflection;
using Google.Protobuf;
using Google.Protobuf.Reflection;

namespace ProtoMonitor.Component.Proto
{
    /// <summary>
    /// The part of the ICD that Protocol Buffers does not know: which messages are sent, their address, and the
    /// unit and range of a field. A package has it in one of two forms:
    ///
    /// - The options icd.v1.message and icd.v1.field, if the package was built from the .proto files of the ICD.
    ///   They are found by name and not by number, because their numbers are provisional.
    /// - Lines in the comments, such as "Kind: message", if proto-icd exported the package. The export
    ///   removes the options. The comments are in the documentation file (.xml) of the package.
    ///
    /// Only packages of proto-icd 0.5.0 and older have an address. They do not have the line "Kind: message".
    /// </summary>
    public class IcdMetadata
    {
        private static readonly string[] OldLabels = { "Sent by", "Received by", "Messages per second", "Exchange", "Routing key" };

        private readonly FieldDescriptor _message;
        private readonly FieldDescriptor _field;
        private readonly IReadOnlyDictionary<string, string> _comments;

        public IcdMetadata(IcdPackage package)
        {
            var extensions = (package?.Files ?? Array.Empty<FileDescriptor>())
                .SelectMany(f => f.Extensions.UnorderedExtensions).ToList();
            _message = extensions.FirstOrDefault(e => e.FullName == "icd.v1.message");
            _field = extensions.FirstOrDefault(e => e.FullName == "icd.v1.field");
            _comments = package?.Comments ?? new Dictionary<string, string>();
        }

        /// <summary>True if the message is sent on its own. Otherwise it is a structure.</summary>
        public bool IsSent(MessageDescriptor message) => _message != null
            ? Read(_message, message.GetOptions()) != null
            : Line(Comment(message), "Kind") == "message" || OldLabels.Any(label => Line(Comment(message), label) != null);

        /// <summary>The broker address of a message. A part that the ICD does not define is empty.</summary>
        public (string exchange, string routingKey) Address(MessageDescriptor message)
        {
            if (_message == null)
                return (Line(Comment(message), "Exchange") ?? "", Line(Comment(message), "Routing key") ?? "");

            var transport = Value(Read(_message, message.GetOptions()), "transport") as IMessage;
            return (Value(transport, "exchange") as string ?? "", Value(transport, "routing_key") as string ?? "");
        }

        /// <summary>Unit and range of a field, e.g. "°C, -20 … 90", or null.</summary>
        public string FieldNote(FieldDescriptor field)
        {
            string unit, min, max;
            if (_field != null)
            {
                var info = Read(_field, field.GetOptions());
                string Number(string name) => Value(info, name) is double d ? d.ToString(CultureInfo.InvariantCulture) : null;
                (unit, min, max) = (Value(info, "unit") as string, Number("min"), Number("max"));
            }
            else
            {
                var comment = Comment(field);
                (unit, min, max) = (Line(comment, "Unit"), Line(comment, "Minimum"), Line(comment, "Maximum"));
            }

            var range = min != null && max != null ? $"{min} … {max}"
                : min != null ? $"≥ {min}"
                : max != null ? $"≤ {max}"
                : null;
            var note = string.Join(", ", new[] { unit, range }.Where(s => !string.IsNullOrEmpty(s)));
            return note == "" ? null : note;
        }

        private string Comment(MessageDescriptor message) => _comments.GetValueOrDefault($"T:{ClassName(message)}", "");

        private string Comment(FieldDescriptor field)
        {
            // The name of the C# property is known from its constant, such as TemperatureFieldNumber = 2.
            const string suffix = "FieldNumber";
            var constant = field.ContainingType.ClrType?.GetFields(BindingFlags.Public | BindingFlags.Static)
                .FirstOrDefault(f => f.IsLiteral && f.Name.EndsWith(suffix, StringComparison.Ordinal)
                                     && f.GetRawConstantValue() is int number && number == field.FieldNumber);
            return constant == null
                ? ""
                : _comments.GetValueOrDefault($"P:{ClassName(field.ContainingType)}.{constant.Name[..^suffix.Length]}", "");
        }

        private static string ClassName(MessageDescriptor message) => message.ClrType?.FullName?.Replace('+', '.');

        /// <summary>Text after "label: ". proto-icd adds its lines after the comment of the author, so the last one counts.</summary>
        private static string Line(string comment, string label) => comment.Split('\n')
            .Select(l => l.Trim())
            .LastOrDefault(l => l.StartsWith(label + ": ", StringComparison.Ordinal))?[(label.Length + 2)..];

        /// <summary>
        /// Reads an option from the bytes of all options. The extension API of Google.Protobuf fails when a second
        /// ICD package is loaded into the process, which happens when an uploaded package is checked.
        /// </summary>
        private static IMessage Read(FieldDescriptor extension, IMessage options)
        {
            if (extension == null || options == null) return null;

            IMessage result = null;
            var input = new CodedInputStream(options.ToByteArray());
            uint tag;
            while ((tag = input.ReadTag()) != 0)
            {
                if (WireFormat.GetTagFieldNumber(tag) != extension.FieldNumber
                    || WireFormat.GetTagWireType(tag) != WireFormat.WireType.LengthDelimited)
                {
                    input.SkipLastField();
                    continue;
                }

                result ??= extension.MessageType.Parser.ParseFrom(Array.Empty<byte>());
                result.MergeFrom(input.ReadBytes());
            }

            return result;
        }

        private static object Value(IMessage message, string name)
        {
            var field = message?.Descriptor.FindFieldByName(name);
            if (field == null || (field.HasPresence && !field.Accessor.HasValue(message))) return null;
            return field.Accessor.GetValue(message);
        }
    }
}
