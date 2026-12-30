namespace ProtoMonitor.API.Models
{
    /// <summary>Server-side "about" info (GET /api/about) — currently the ICD the monitor decodes against.</summary>
    public class AboutInfo
    {
        /// <summary>Name of the ICD package (e.g. "Bakery"), or null if no ICD is loaded.</summary>
        public string IcdName { get; set; }

        /// <summary>Version of the ICD package.</summary>
        public string IcdVersion { get; set; }
    }
}
