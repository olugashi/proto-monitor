using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace ProtoMonitor.API.Client
{
    /// <summary>
    /// Development-only: spawns the Vite dev server (<c>npm run dev</c>) as a child process so a single
    /// <c>dotnet run</c> starts both the API and the client, and shuts it down with the API. In Production
    /// this service is not registered (the built client is served as static files instead).
    /// </summary>
    public class ClientDevServerHostedService : IHostedService
    {
        private readonly ClientHostingConfig _config;
        private readonly IHostEnvironment _env;
        private readonly ILogger<ClientDevServerHostedService> _logger;
        private Process _process;

        public ClientDevServerHostedService(
            ClientHostingConfig config,
            IHostEnvironment env,
            ILogger<ClientDevServerHostedService> logger)
        {
            _config = config;
            _env = env;
            _logger = logger;
        }

        public Task StartAsync(CancellationToken cancellationToken)
        {
            var clientDir = Path.GetFullPath(Path.Combine(_env.ContentRootPath, _config.ClientDirectory));
            if (!Directory.Exists(clientDir))
            {
                _logger.LogWarning("Client dev server not started: directory not found: {Dir}", clientDir);
                return Task.CompletedTask;
            }

            // npm is a shell script/.cmd, so it must be launched through the platform shell.
            var isWindows = RuntimeInformation.IsOSPlatform(OSPlatform.Windows);
            var startInfo = new ProcessStartInfo
            {
                FileName = isWindows ? "cmd.exe" : "npm",
                Arguments = isWindows ? "/c npm run dev" : "run dev",
                WorkingDirectory = clientDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };

            try
            {
                _process = new Process { StartInfo = startInfo, EnableRaisingEvents = true };
                _process.OutputDataReceived += (_, e) => { if (e.Data != null) _logger.LogInformation("[vite] {Line}", e.Data); };
                _process.ErrorDataReceived += (_, e) => { if (e.Data != null) _logger.LogWarning("[vite] {Line}", e.Data); };
                _process.Start();
                _process.BeginOutputReadLine();
                _process.BeginErrorReadLine();
                _logger.LogInformation("Started Vite dev server (pid {Pid}) in {Dir}", _process.Id, clientDir);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to start Vite dev server. Is Node/npm installed and on PATH?");
                _process = null;
                return Task.CompletedTask;
            }

            if (_config.OpenBrowser)
                TryOpenBrowser(_config.DevServerUrl);

            return Task.CompletedTask;
        }

        public Task StopAsync(CancellationToken cancellationToken)
        {
            if (_process == null || _process.HasExited)
                return Task.CompletedTask;

            try
            {
                _logger.LogInformation("Stopping Vite dev server (pid {Pid})", _process.Id);
                // Kill the whole tree: cmd.exe -> node -> esbuild children.
                _process.Kill(entireProcessTree: true);
                _process.WaitForExit(5000);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Error stopping Vite dev server");
            }
            finally
            {
                _process.Dispose();
                _process = null;
            }

            return Task.CompletedTask;
        }

        private void TryOpenBrowser(string url)
        {
            try
            {
                if (RuntimeInformation.IsOSPlatform(OSPlatform.Windows))
                    Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true });
                else if (RuntimeInformation.IsOSPlatform(OSPlatform.Linux))
                    Process.Start("xdg-open", url);
                else if (RuntimeInformation.IsOSPlatform(OSPlatform.OSX))
                    Process.Start("open", url);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not open browser at {Url}", url);
            }
        }
    }
}
