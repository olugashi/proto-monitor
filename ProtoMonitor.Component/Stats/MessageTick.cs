using System;

namespace ProtoMonitor.Component.Stats
{
    /// <summary>
    /// Lightweight "firehose" event pushed for EVERY captured message (no decoded body).
    /// Feeds the live left-hand message list and the rate graphs without flooding clients
    /// with full payloads. Full content is delivered separately, only for subscribed types.
    /// </summary>
    public class MessageTick
    {
        public string MsgType { get; set; }
        public string Category { get; set; }
        public string RoutingKey { get; set; }
        public long SeqNo { get; set; }
        public DateTime TimestampUtc { get; set; }
        public int SizeBytes { get; set; }

        /// <summary>Running total count for this type at the moment of capture.</summary>
        public long TotalCount { get; set; }

        /// <summary>Instantaneous rate (Hz) for this type over the sliding window.</summary>
        public double RateHz { get; set; }
    }
}
