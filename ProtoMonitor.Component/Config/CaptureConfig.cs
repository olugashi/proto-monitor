using System.Collections.Generic;

namespace ProtoMonitor.Component.Config
{
    /// <summary>
    /// Section "Capture" of the settings. The exchanges of the ICD are always captured. This section adds
    /// others, for traffic that the ICD does not describe.
    /// </summary>
    public class CaptureConfig
    {
        public string VirtualHost { get; set; } = "/";

        public List<CaptureBinding> Bindings { get; set; } = new List<CaptureBinding>();
    }

    public class CaptureBinding
    {
        public string Exchange { get; set; }

        /// <summary># receives everything from a topic or fanout exchange. A direct exchange needs the exact key.</summary>
        public string RoutingKey { get; set; } = "#";
    }
}
