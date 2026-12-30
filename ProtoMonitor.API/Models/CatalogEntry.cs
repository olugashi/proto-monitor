namespace ProtoMonitor.API.Models
{
    /// <summary>One row in the message catalog (GET /api/catalog) - the messages that can be sent, without structures.</summary>
    public class CatalogEntry
    {
        public string MsgType { get; set; }
        public string Category { get; set; }

        /// <summary>True if the type is in the ICD and can be decoded.</summary>
        public bool HasSchema { get; set; }
    }
}
