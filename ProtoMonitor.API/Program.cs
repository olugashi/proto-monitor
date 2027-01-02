using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using System;
using System.IO;

namespace ProtoMonitor.API
{
    public class Program
    {
        public static int Main(string[] args)
        {
            var openBrowser = Desktop.IsDesktop;
            while (true)
            {
                using var host = TryBuild(args);
                if (host == null)
                    return Desktop.Fail();

                if (openBrowser && Desktop.OpenRunning(host))
                    return 0;

                try
                {
                    host.Start();
                }
                catch (IOException ex) when (Desktop.IsDesktop) // the port is in use
                {
                    Console.Error.WriteLine(ex.Message);
                    Console.Error.WriteLine(Desktop.OtherPort);
                    return Desktop.Fail();
                }

                if (Desktop.IsDesktop)
                    Desktop.Started(host, openBrowser);
                openBrowser = false;

                host.WaitForShutdown();

                // A new ICD is used from the next start, which follows at once in the same process.
                if (!host.Services.GetRequiredService<RestartRequest>().IsRequested)
                    return 0;
            }
        }

        private static IHost TryBuild(string[] args)
        {
            try
            {
                return CreateHostBuilder(args).Build();
            }
            catch (InvalidDataException ex) // the RabbitMQ configuration or settings.json
            {
                Console.Error.WriteLine(ex.Message + (ex.InnerException == null ? "" : " " + ex.InnerException.Message));
                return null;
            }
        }

        public static IHostBuilder CreateHostBuilder(string[] args)
        {
            var builder = Host.CreateDefaultBuilder(args)
                .ConfigureLogging(logging =>
                {
                    logging.ClearProviders();
                    logging.AddSimpleConsole(o =>
                    {
                        o.TimestampFormat = "yyyy-MM-dd HH:mm:ss.fff ";
                        o.SingleLine = true;
                    });
                });
            if (Desktop.IsDesktop)
                // A shortcut can start the program in any folder.
                builder.UseContentRoot(AppContext.BaseDirectory)
                    .ConfigureAppConfiguration((_, configuration) => Desktop.AddSettings(configuration, args));

            return builder.ConfigureWebHostDefaults(webBuilder => webBuilder.UseStartup<Startup>());
        }
    }
}
