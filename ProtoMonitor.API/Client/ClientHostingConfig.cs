namespace ProtoMonitor.API.Client
{
    /// <summary>
    /// Controls how the API brings up the React client.
    /// - In Development the API can spawn the Vite dev server (<c>npm run dev</c>) as a child process
    ///   so a single "run" starts both, with hot-reload preserved.
    /// - In Production the API serves the pre-built client (<c>client/dist</c>) as static files from the
    ///   same origin, so there is one process and one port and Node is not needed at runtime.
    /// Bound from the "ClientHosting" section of appsettings.json.
    /// </summary>
    public class ClientHostingConfig
    {
        /// <summary>
        /// Spawn <c>npm run dev</c> as a child process on startup (Development only). The child is killed
        /// when the API shuts down. Set false to run the client yourself.
        /// </summary>
        public bool StartDevServer { get; set; } = true;

        /// <summary>Client project directory, relative to the API content root (or an absolute path).</summary>
        public string ClientDirectory { get; set; } = "../client";

        /// <summary>URL the Vite dev server listens on (used to open the browser). Must match vite.config.ts.</summary>
        public string DevServerUrl { get; set; } = "http://localhost:5173";

        /// <summary>Open the default browser at <see cref="DevServerUrl"/> once the dev server is spawned.</summary>
        public bool OpenBrowser { get; set; } = true;

        /// <summary>
        /// Directory holding the built client (<c>index.html</c> + assets) to serve as static files in
        /// Production. Relative to the API content root or absolute. Defaults to the Vite build output.
        /// </summary>
        public string StaticFilesPath { get; set; } = "../client/dist";
    }
}
