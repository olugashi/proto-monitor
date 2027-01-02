using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;

namespace ProtoMonitor.API
{
    /// <summary>
    /// The differences of the program that a user installs on a computer: it opens the browser, accepts connections
    /// only from this computer, and keeps the ICD and the settings in a folder of the user, which an update does not
    /// touch. build/package.mjs turns this on.
    /// </summary>
    internal static class Desktop
    {
        private const string DefaultUrl = "http://127.0.0.1:5000";

        public static bool IsDesktop { get; } = AppContext.TryGetSwitch("ProtoMonitor.Desktop", out var on) && on;

        public static string Folder { get; } = Environment.GetEnvironmentVariable("PROTO_MONITOR_DATA") is { Length: > 0 } folder
            ? Path.GetFullPath(folder)
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData, Environment.SpecialFolderOption.Create), "proto-monitor");

        /// <summary>Adds the files in the folder of the user. Environment variables and arguments win over them.</summary>
        public static void AddSettings(IConfigurationBuilder configuration, string[] args)
        {
            Directory.CreateDirectory(Folder);
            var shared = Path.Combine(Folder, "RmqConfiguration.json");
            var defaults = new Dictionary<string, string> { ["Urls"] = DefaultUrl };
            if (File.Exists(shared))
                defaults["Capture:ConfigurationFile"] = shared;

            configuration.AddInMemoryCollection(defaults);
            configuration.AddJsonFile(Path.Combine(Folder, "settings.json"), optional: true, reloadOnChange: false);
            configuration.AddEnvironmentVariables("ASPNETCORE_");
            configuration.AddEnvironmentVariables();
            configuration.AddCommandLine(args);
        }

        public static void Started(IHost host, bool openBrowser)
        {
            var url = host.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()?.Addresses.FirstOrDefault() ?? DefaultUrl;
            Console.WriteLine($"Proto Monitor is running at {url}");
            Console.WriteLine($"Settings and ICD: {Folder}");
            Console.WriteLine("Close this window to stop it.");
            if (openBrowser && host.Services.GetRequiredService<IConfiguration>().GetValue("Browser", true))
                OpenBrowser(url);
        }

        /// <summary>A second start opens the program that already runs.</summary>
        public static bool OpenRunning(IHost host)
        {
            var configuration = host.Services.GetRequiredService<IConfiguration>();
            var url = configuration["Urls"]?.Split(';')[0] ?? DefaultUrl;
            if (!IsMonitor(url))
                return false;

            Console.WriteLine($"Proto Monitor is already running at {url}");
            if (configuration.GetValue("Browser", true))
                OpenBrowser(url);
            return true;
        }

        public static string OtherPort =>
            $"Choose another port in {Path.Combine(Folder, "settings.json")}: {{ \"Urls\": \"http://127.0.0.1:5001\" }}";

        /// <summary>Keeps the window open, so that the user can read why the program did not start.</summary>
        public static int Fail()
        {
            if (IsDesktop && OperatingSystem.IsWindows() && !Console.IsInputRedirected)
            {
                Console.Error.WriteLine("Press Enter to close this window.");
                Console.ReadLine();
            }

            return 1;
        }

        private static bool IsMonitor(string url)
        {
            try
            {
                // The program runs on this computer, so no proxy is needed.
                using var client = new HttpClient(new HttpClientHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(5) };
                return client.GetStringAsync(url + "/api/about").GetAwaiter().GetResult().Contains("\"icdName\"");
            }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException or UriFormatException or InvalidOperationException)
            {
                return false;
            }
        }

        private static void OpenBrowser(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true })?.Dispose();
            }
            catch (Exception e) when (e is Win32Exception or PlatformNotSupportedException)
            {
                // The address is on the screen, so the user can open it.
            }
        }
    }

    /// <summary>Tells the program to start again after the host stopped.</summary>
    public sealed class RestartRequest
    {
        public bool IsRequested { get; set; }
    }
}
