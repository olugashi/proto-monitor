using System.Collections.Generic;

namespace ProtoMonitor.Component.Config
{
    /// <summary>
    /// The "MonitorAnalysis" section of the settings - what the tool decodes/graphs and how much
    /// history it keeps. See CaptureConfig for what is captured.
    /// </summary>
    public class MonitorAnalysisConfig
    {
        /// <summary>
        /// When true, EVERY known type is decoded to full JSON. When false, only types listed in
        /// <see cref="DecodeTypes"/> are decoded (others still appear in the list as metadata-only ticks).
        /// </summary>
        public bool DecodeAllKnownTypes { get; set; } = true;

        /// <summary>Explicit allow-list of message type names to decode (used when DecodeAllKnownTypes is false).</summary>
        public List<string> DecodeTypes { get; set; } = new List<string>();

        /// <summary>Number of recent messages retained per type in the ring buffer (for the LOG/flow view).</summary>
        public int HistoryBufferSize { get; set; } = 500;

        /// <summary>Sliding window (seconds) used to compute the per-type rate (Hz).</summary>
        public double RateWindowSeconds { get; set; } = 5.0;

        /// <summary>Max bytes of the body captured as a hex preview for undecodable types.</summary>
        public int HexPreviewBytes { get; set; } = 64;
    }
}
