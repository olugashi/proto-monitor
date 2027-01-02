using System.Collections.Generic;

namespace ProtoMonitor.Component.Config
{
    /// <summary>
    /// Section "Capture" of the settings. It names the exchanges to capture. Those that a package of
    /// proto-icd 0.5.0 or older names are added to them.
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
