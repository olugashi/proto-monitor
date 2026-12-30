using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using Google.Protobuf.Reflection;

namespace ProtoMonitor.Component.Proto
{
    public interface IIcdSchemaProvider
    {
        /// <summary>Returns the ICD field tree for a message type, or null if the type is unknown.</summary>
        IcdSchemaNode GetSchema(string msgType);
    }

    /// <summary>
    /// Builds the ICD structure tree of a message from its proto descriptor. Results are cached per type.
    /// Recursion is depth-limited and cycle-guarded, because a proto message can contain itself.
    /// </summary>
    public class IcdSchemaProvider : IIcdSchemaProvider
    {
        private const int MaxDepth = 12;

        private readonly IProtoTypeRegistry _registry;
        private readonly ConcurrentDictionary<string, IcdSchemaNode> _cache = new(StringComparer.Ordinal);

        public IcdSchemaProvider(IProtoTypeRegistry registry)
        {
            _registry = registry;
        }

        public IcdSchemaNode GetSchema(string msgType)
        {
            var message = _registry.Find(msgType);
            if (message == null) return null;
            return _cache.GetOrAdd(message.Name, _ => new IcdSchemaNode
            {
                Name = message.Name,
                Type = message.Descriptor.FullName,
                Children = Fields(message.Descriptor, new HashSet<string>()),
            });
        }

        private List<IcdSchemaNode> Fields(MessageDescriptor message, HashSet<string> ancestors)
        {
            // Well-known types, such as Timestamp, are shown as one value, like in the decoded message.
            if (message.File.Package == "google.protobuf" || ancestors.Count >= MaxDepth || !ancestors.Add(message.FullName))
                return new List<IcdSchemaNode>();

            var nodes = message.Fields.InDeclarationOrder().Select(f => Node(f, ancestors)).ToList();
            ancestors.Remove(message.FullName);
            return nodes;
        }

        private IcdSchemaNode Node(FieldDescriptor field, HashSet<string> ancestors)
        {
            // The content of a map is its value; the key is a part of the type.
            var content = field.IsMap ? field.MessageType.FindFieldByNumber(2) : field;
            var oneof = field.RealContainingOneof;
            var type = field.IsMap ? $"map<{TypeName(field.MessageType.FindFieldByNumber(1))}, {TypeName(content)}>"
                : field.IsRepeated ? $"repeated {TypeName(field)}"
                : oneof != null ? $"{TypeName(field)} (oneof {oneof.Name})"
                : field.HasPresence && field.FieldType != FieldType.Message && field.FieldType != FieldType.Group
                    ? $"optional {TypeName(field)}"
                    : TypeName(field);
            var isEnum = content.FieldType == FieldType.Enum;

            return new IcdSchemaNode
            {
                Name = field.Name,
                Type = type,
                Note = _registry.Metadata.FieldNote(field),
                IsCollection = field.IsRepeated,
                IsEnum = isEnum,
                Children = isEnum
                    ? content.EnumType.Values.Select(v => new IcdSchemaNode { Name = v.Name, Type = $"= {v.Number}" }).ToList()
                    : content.FieldType is FieldType.Message or FieldType.Group
                        ? Fields(content.MessageType, ancestors)
                        : new List<IcdSchemaNode>(),
            };
        }

        private static string TypeName(FieldDescriptor field) => field.FieldType switch
        {
            FieldType.Message or FieldType.Group => field.MessageType.Name,
            FieldType.Enum => field.EnumType.Name,
            var scalar => scalar.ToString().ToLowerInvariant(),
        };
    }
}
