using System;

namespace ProtoMonitor.Component.Stats
{
    /// <summary>
    /// Uniform, transport-agnostic representation of a single captured message.
    /// This is what the SignalR hub and REST API expose to the client. It is built for
    /// EVERY captured message; <see cref="Json"/> is populated only for message types that
    /// were successfully decoded (see <see cref="DecodeError"/> otherwise).
    /// </summary>
    public class MessageEnvelope
    {
        /// <summary>Name of the message in the ICD, e.g. "OvenReading", or the AMQP type or routing key if it is not in the ICD.</summary>
        public string MsgType { get; set; }

        /// <summary>Proto package of the message without its version, e.g. "oven".</summary>
        public string Category { get; set; }

        /// <summary>Full AMQP routing key, e.g. "oven.reading".</summary>
        public string RoutingKey { get; set; }

        /// <summary>Monotonic per-type sequence number assigned on capture.</summary>
        public long SeqNo { get; set; }

        /// <summary>UTC capture timestamp (server clock).</summary>
        public DateTime TimestampUtc { get; set; }

        /// <summary>Raw AMQP body size in bytes.</summary>
        public int SizeBytes { get; set; }

        /// <summary>Decoded message content as a JSON object, or null when not decoded.</summary>
        public object Json { get; set; }

        /// <summary>Set when decoding was attempted but failed; null on success or when decode was skipped.</summary>
        public string DecodeError { get; set; }

        /// <summary>Hex preview of the first bytes of the body (fallback for undecodable types).</summary>
        public string BodyHexPreview { get; set; }
    }
}
