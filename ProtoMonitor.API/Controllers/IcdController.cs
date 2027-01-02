using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using ProtoMonitor.Component.Proto;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace ProtoMonitor.API.Controllers
{
    /// <summary>
    /// Uploading a new ICD NuGet package. The package is stored and the server restarts so it
    /// comes back up decoding against the new ICD. The process stays the same, see Program.
    /// </summary>
    [ApiController]
    [Route("api/icd")]
    public class IcdController : ControllerBase
    {
        private const long MaxUploadBytes = 100 * 1024 * 1024; // 100 MB guard

        private readonly IIcdPluginService _plugin;
        private readonly IHostApplicationLifetime _lifetime;
        private readonly RestartRequest _restart;
        private readonly ILogger<IcdController> _logger;

        public IcdController(IIcdPluginService plugin, IHostApplicationLifetime lifetime, RestartRequest restart,
            ILogger<IcdController> logger)
        {
            _plugin = plugin;
            _lifetime = lifetime;
            _restart = restart;
            _logger = logger;
        }

        /// <summary>
        /// Checks and stores an uploaded .nupkg and restarts the server to load it. Returns 200 before the
        /// restart is triggered so the response reaches the client first.
        /// </summary>
        [HttpPost]
        [RequestSizeLimit(MaxUploadBytes)]
        public async Task<IActionResult> Upload(IFormFile file, CancellationToken cancellationToken)
        {
            // The package contains code, and a form of another website can post to this address. CORS does not stop that.
            if (Request.Headers.Origin is { Count: > 0 } origin
                && !(Uri.TryCreate(origin, UriKind.Absolute, out var uri)
                     && string.Equals(uri.Authority, Request.Host.Value, StringComparison.OrdinalIgnoreCase)))
                return StatusCode(StatusCodes.Status403Forbidden, new { error = "Load the ICD from the page of the monitor." });

            if (file == null || file.Length == 0)
                return BadRequest(new { error = "No file uploaded." });

            if (!file.FileName.EndsWith(".nupkg", StringComparison.OrdinalIgnoreCase))
                return BadRequest(new { error = "Expected a .nupkg file." });

            try
            {
                using (var stream = file.OpenReadStream())
                    await _plugin.SaveNupkgAsync(stream, cancellationToken);
            }
            catch (InvalidDataException ex)
            {
                _logger.LogWarning(ex, "Rejected ICD upload {FileName}", file.FileName);
                return BadRequest(new { error = ex.Message });
            }

            _logger.LogInformation("Stored ICD upload {FileName}; restarting to apply.", file.FileName);
            ScheduleRestart();

            return Ok(new { message = "ICD stored; server is restarting to apply it." });
        }

        /// <summary>Stops the host shortly after responding. Program then starts it again with the new ICD.</summary>
        private void ScheduleRestart()
        {
            _restart.IsRequested = true;
            _ = Task.Run(async () =>
            {
                await Task.Delay(500);
                _lifetime.StopApplication();
            });
        }
    }
}
