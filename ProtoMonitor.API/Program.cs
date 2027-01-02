using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using System;
using System.IO;

namespace ProtoMonitor.API
{
    public class Program
    {
        public static void Main(string[] args)
        {
            IHost host;
            try
            {
                host = CreateHostBuilder(args).Build();
            }
            catch (InvalidDataException ex) // the RabbitMQ configuration
            {
                Console.Error.WriteLine(ex.Message);
                Environment.ExitCode = 1;
                return;
            }

            host.Run();
        }

        public static IHostBuilder CreateHostBuilder(string[] args) =>
            Host.CreateDefaultBuilder(args)
                .ConfigureLogging(logging =>
                {
                    logging.ClearProviders();
                    logging.AddSimpleConsole(o =>
                    {
                        o.TimestampFormat = "yyyy-MM-dd HH:mm:ss.fff ";
                        o.SingleLine = true;
                    });
                })
                .ConfigureWebHostDefaults(webBuilder =>
                {
                    webBuilder.UseStartup<Startup>();
                });
    }
}
