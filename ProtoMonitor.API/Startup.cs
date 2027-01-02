using ProtoMonitor.API.Client;
using ProtoMonitor.API.SignalR;
using ProtoMonitor.Component.Config;
using ProtoMonitor.Component.Proto;
using ProtoMonitor.Component.RabbitMQ;
using ProtoMonitor.Component.Stats;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.OpenApi;
using System;
using System.IO;

namespace ProtoMonitor.API
{
    public class Startup
    {
        private readonly bool _isDevelopment;

        public Startup(IConfiguration configuration, IWebHostEnvironment env)
        {
            Configuration = configuration;
            _isDevelopment = env.IsDevelopment();
        }

        public IConfiguration Configuration { get; }

        public void ConfigureServices(IServiceCollection services)
        {
            services.AddControllers();
            services.AddHealthChecks();
            services.AddSignalR(o => o.EnableDetailedErrors = true);

            services.AddSwaggerGen(c =>
                c.SwaggerDoc("v1", new OpenApiInfo { Title = "ProtoMonitor", Version = "v1" }));

            // Analysis configuration (decode scope, history size, rate window).
            var analysis = Configuration.GetSection("MonitorAnalysis").Get<MonitorAnalysisConfig>()
                           ?? new MonitorAnalysisConfig();
            services.AddSingleton(analysis);

            // Client hosting: spawn the Vite dev server in Development; serve the built client in Production.
            var clientHosting = Configuration.GetSection("ClientHosting").Get<ClientHostingConfig>()
                                ?? new ClientHostingConfig();
            services.AddSingleton(clientHosting);

            // Core singletons.
            services.AddSingleton<IProtoTypeRegistry>(sp =>
            {
                var log = sp.GetRequiredService<ILogger<IcdPluginService>>();
                return new ProtoTypeRegistry(sp.GetRequiredService<IcdPluginService>().LoadStored(m => log.LogInformation("{Message}", m)),
                    sp.GetRequiredService<RmqConfiguration>());
            });
            services.AddSingleton<IIcdSchemaProvider, IcdSchemaProvider>();
            services.AddSingleton<IMessageStatsService, MessageStatsService>();

            // Accepts an uploaded ICD NuGet package and stores it for the next startup.
            services.AddSingleton(new IcdPluginService(
                Desktop.IsDesktop ? Path.Combine(Desktop.Folder, "plugin") : IcdPluginService.DefaultDirectory));
            services.AddSingleton<IIcdPluginService>(sp => sp.GetRequiredService<IcdPluginService>());
            services.AddSingleton<RestartRequest>();

            // Receives and decodes the traffic of RabbitMQ.
            var capture = Configuration.GetSection("Capture").Get<CaptureConfig>() ?? new CaptureConfig();
            services.AddSingleton(capture);
            services.AddSingleton(RmqConfiguration.Load(capture.ConfigurationFile));
            services.AddSingleton<CaptureHandler>();
            services.AddHostedService<RabbitMqCapture>();

            // Pushes captured messages to SignalR clients.
            services.AddHostedService<MonitorBroadcaster>();

            // In Development, bring up the Vite dev server as a child process (hot-reload). In Production
            // (Docker) the client is pre-built and served as static files, so no child process is needed.
            if (_isDevelopment && clientHosting.StartDevServer)
                services.AddHostedService<ClientDevServerHostedService>();
        }

        public void Configure(IApplicationBuilder app, IWebHostEnvironment env,
            ClientHostingConfig clientHosting, ILogger<Startup> logger)
        {
            if (env.IsDevelopment())
                app.UseDeveloperExceptionPage();

            app.UseSwagger();
            app.UseSwaggerUI(c => c.SwaggerEndpoint("/swagger/v1/swagger.json", "ProtoMonitor v1"));

            // Serve the pre-built client (Vite dist) from the API origin. Relevant in Production (Docker):
            // one process, one port, no Node at runtime. In Development the Vite dev server serves it instead.
            var clientFileProvider = ResolveClientFileProvider(env, clientHosting, logger);
            StaticFileOptions staticOptions = null;
            if (clientFileProvider != null)
            {
                staticOptions = new StaticFileOptions { FileProvider = clientFileProvider };
                app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = clientFileProvider });
                app.UseStaticFiles(staticOptions);
            }

            app.UseRouting();

            app.UseEndpoints(endpoints =>
            {
                MapApiEndpoints(endpoints);
                if (staticOptions != null)
                    // SPA fallback: any non-API, non-file GET returns index.html so client-side routing works.
                    endpoints.MapFallbackToFile("index.html", staticOptions);
            });
        }

        private static void MapApiEndpoints(Microsoft.AspNetCore.Routing.IEndpointRouteBuilder endpoints)
        {
            endpoints.MapControllers();
            endpoints.MapHealthChecks("/health");
            endpoints.MapHub<MonitorHub>("/hubs/monitor", options =>
            {
                options.Transports = HttpTransportType.WebSockets | HttpTransportType.LongPolling;
            });
        }

        /// <summary>
        /// Finds the directory holding the built client (index.html + assets). Tries the configured
        /// <see cref="ClientHostingConfig.StaticFilesPath"/> first, then the API's own wwwroot (where the
        /// Docker image places the build output). Returns null when no build is present (e.g. Development,
        /// where the Vite dev server serves the client instead).
        /// </summary>
        private static IFileProvider ResolveClientFileProvider(
            IWebHostEnvironment env, ClientHostingConfig clientHosting, ILogger logger)
        {
            var candidates = new[]
            {
                Path.IsPathRooted(clientHosting.StaticFilesPath)
                    ? clientHosting.StaticFilesPath
                    : Path.GetFullPath(Path.Combine(env.ContentRootPath, clientHosting.StaticFilesPath)),
                Path.Combine(env.ContentRootPath, "wwwroot"),
            };

            foreach (var dir in candidates)
            {
                if (Directory.Exists(dir) && File.Exists(Path.Combine(dir, "index.html")))
                {
                    logger.LogInformation("Serving client static files from {Dir}", dir);
                    return new PhysicalFileProvider(dir);
                }
            }

            logger.LogInformation(
                "No built client found (looked in: {Dirs}); relying on the Vite dev server for the UI.",
                string.Join(", ", candidates));
            return null;
        }
    }
}
