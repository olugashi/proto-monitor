using System;

namespace ProtoMonitor.Component.Stats
{
    /// <summary>Per-message-type summary shown in the left-hand catalog list (via GET /api/stats).</summary>
    public class TypeStat
    {
        public string MsgType { get; set; }
        public string Category { get; set; }

        public long TotalCount { get; set; }
        public double RateHz { get; set; }
        public DateTime? LastSeenUtc { get; set; }
        public int LastSizeBytes { get; set; }

        /// <summary>True once at least one message of this type was seen on the wire.</summary>
        public bool SeenOnWire { get; set; }
    }
}
