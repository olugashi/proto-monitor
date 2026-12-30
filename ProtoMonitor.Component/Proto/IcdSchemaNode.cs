using System.Collections.Generic;

namespace ProtoMonitor.Component.Proto
{
    /// <summary>One node in the ICD structure tree of a message, built from its proto descriptor.</summary>
    public class IcdSchemaNode
    {
        /// <summary>Field name as in the .proto file, or the name of an enum value.</summary>
        public string Name { get; set; }

        /// <summary>Proto type, e.g. "double", "repeated Dough", "map&lt;string, int32&gt;".</summary>
        public string Type { get; set; }

        /// <summary>Unit and range from the ICD, e.g. "°C, -20 … 90", or null.</summary>
        public string Note { get; set; }

        /// <summary>True for repeated fields and maps.</summary>
        public bool IsCollection { get; set; }

        /// <summary>True for an enum. Its children are its values.</summary>
        public bool IsEnum { get; set; }

        /// <summary>Fields of a structure or values of an enum.</summary>
        public List<IcdSchemaNode> Children { get; set; } = new List<IcdSchemaNode>();
    }
}
