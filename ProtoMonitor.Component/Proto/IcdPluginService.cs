using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

namespace ProtoMonitor.Component.Proto
{
    public interface IIcdPluginService
    {
        /// <summary>
        /// Checks an uploaded NuGet package and stores it as the ICD. It is used from the next process
        /// startup. Throws <see cref="InvalidDataException"/> if it is not an ICD package; the stored ICD
        /// then stays as it is.
        /// </summary>
        Task SaveNupkgAsync(Stream nupkg, CancellationToken cancellationToken = default);
    }

    /// <summary>
    /// Keeps the ICD package in the "plugin" folder next to the app, so the ICD can be replaced without a
    /// rebuild. The folder is empty on a clean installation: the monitor then shows undecoded traffic until
    /// an ICD is loaded.
    /// </summary>
    public class IcdPluginService : IIcdPluginService
    {
        public static string DefaultDirectory => Path.Combine(AppContext.BaseDirectory, "plugin");

        private readonly string _directory;

        public IcdPluginService() : this(DefaultDirectory) { }

        public IcdPluginService(string directory)
        {
            _directory = directory;
        }

        public string PackagePath => Path.Combine(_directory, "icd.nupkg");

        /// <summary>Loads the stored ICD, or returns null if there is none or it cannot be loaded.</summary>
        public IcdPackage LoadStored(Action<string> log = null)
        {
            if (!File.Exists(PackagePath))
            {
                log?.Invoke("No ICD is loaded. Use the menu, Load ICD, to load a NuGet package.");
                return null;
            }

            try
            {
                var package = IcdPackage.Load(PackagePath);
                log?.Invoke($"Loaded ICD {package.Name} {package.Version}");
                return package;
            }
            catch (InvalidDataException ex)
            {
                // Never let a bad ICD stop the app: the user needs it to load another one.
                log?.Invoke(ex.Message);
                return null;
            }
        }

        public async Task SaveNupkgAsync(Stream nupkg, CancellationToken cancellationToken = default)
        {
            Directory.CreateDirectory(_directory);
            // In the same folder, so that the final move is atomic also when the folder is a mounted volume.
            var temp = Path.Combine(_directory, $".upload-{Guid.NewGuid():N}");
            try
            {
                await using (var file = File.Create(temp))
                    await nupkg.CopyToAsync(file, cancellationToken).ConfigureAwait(false);

                var registry = new ProtoTypeRegistry(IcdPackage.Load(temp, collectible: true));
                if (registry.Messages.Count == 0)
                    throw new InvalidDataException(
                        "The package contains only structures. In proto-icd, choose the kind \"Message (sent)\" for each message that is sent, then publish and export again.");

                File.Move(temp, PackagePath, overwrite: true);
            }
            finally
            {
                File.Delete(temp);
            }
        }
    }
}
