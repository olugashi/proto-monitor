#nullable enable annotations
using System.IO.Compression;
using System.Reflection;
using System.Text.Json;
using Google.Protobuf;
using Google.Protobuf.WellKnownTypes;
using Oven.V1;
using ProtoMonitor.Component.Config;
using ProtoMonitor.Component.Proto;
using ProtoMonitor.Component.RabbitMQ;
using ProtoMonitor.Component.Stats;
using Test.V1;
using Xunit;

namespace ProtoMonitor.Tests;

public class MonitorTests
{
    private static readonly string Nupkg = Metadata("SampleNupkg");

    private static string Metadata(string key) => typeof(MonitorTests).Assembly
        .GetCustomAttributes<AssemblyMetadataAttribute>().Single(a => a.Key == key).Value!;

    private static readonly ProtoTypeRegistry Registry = new(IcdPackage.Load(Nupkg));

    [Fact]
    public void Lists_only_messages_that_are_sent()
    {
        Assert.Equal(["Everything", "NoAddress", "OvenReading", "Start", "Stop"],
            Registry.Messages.Select(m => m.Name).Order(StringComparer.Ordinal));
        Assert.Null(Registry.Find("Dough"));
        Assert.Null(Registry.Find("Inner"));
    }

    [Fact]
    public void Reads_a_package_that_proto_icd_exported_without_options()
    {
        var registry = new ProtoTypeRegistry(IcdPackage.Load(Metadata("ExportedNupkg")));
        var report = Assert.Single(registry.Messages); // Dough is a structure
        Assert.Equal(("OvenReading", "icd.oven", "oven.reading"), (report.Name, report.Exchange, report.RoutingKey));
        var fields = new IcdSchemaProvider(registry).GetSchema("OvenReading").Children;
        Assert.Equal("°C, 0 … 350", fields[1].Note);
        Assert.Equal("°C, -20 … 90", fields[0].Children[0].Note);
    }

    [Fact]
    public async Task Accepts_an_exported_package_without_addresses()
    {
        var folder = Directory.CreateTempSubdirectory().FullName;
        var service = new IcdPluginService(folder);
        await using (var package = File.OpenRead(Metadata("ExportedWithoutAddressNupkg"))) await service.SaveNupkgAsync(package);
        var registry = new ProtoTypeRegistry(service.LoadStored());
        Directory.Delete(folder, true);

        var report = Assert.Single(registry.Messages); // Dough is a structure
        Assert.Equal(("OvenReading", "", ""), (report.Name, report.Exchange, report.RoutingKey));
        Assert.Equal("OvenReading", registry.Resolve("bakery", "bakery.oven.reading", "oven.v1.OvenReading", out _)?.Name);
        Assert.Null(registry.Resolve("bakery", "bakery.oven.reading", null, out _));
    }

    private const string SharedFile = """
        {
          "HostName": "broker", "Port": "5673", "HttpApiPort": 1, "Username": "user", "Password": "secret",
          "AdditionalConfiguration": { "UseRecovery": "true", "SleepBeforePerformingRecoveryInMilliseconds": "10000" },
          "RabbitMQComponentsDefinition": {
            "Exchanges": [{ "Name": "bakery", "Type": "topic", "Durable": "true" }],
            "Queues": [{ "Name": "Bakery.DisplayQueue", "Handlers": ["x"] }],
            "Messages": [
              { "Type": "oven.v1.OvenReading", "ExchangeName": "bakery", "RoutingKey": "a" },
              { "Type": "test.v1.Start", "ExchangeName": "bakery", "RoutingKey": "b" },
              { "Type": "other.v1.Unknown", "ExchangeName": "bakery", "RoutingKey": "b" },
              { "Type": "other.v1.Single", "ExchangeName": "bakery", "RoutingKey": "c" }
            ]
          }
        }
        """;

    private static RmqConfiguration Configuration(string json)
    {
        var path = Path.GetTempFileName();
        File.WriteAllText(path, json);
        try { return RmqConfiguration.Load(path); }
        finally { File.Delete(path); }
    }

    [Fact]
    public void Reads_the_shared_file()
    {
        var file = Configuration(SharedFile);
        Assert.Equal(("broker", 5673, "user", "secret"), (file.HostName, file.Port, file.Username, file.Password));
        Assert.Equal((true, 10000), (file.AdditionalConfiguration.UseRecovery, file.AdditionalConfiguration.SleepBeforePerformingRecoveryInMilliseconds));
        Assert.Empty(RmqConfiguration.Load("").Components.Exchanges); // the file is optional
    }

    [Theory]
    [InlineData("a", null, "OvenReading")]
    [InlineData("a", "test.v1.Start", "Start")] // the type wins
    [InlineData("a", "Nothing", null)] // the address counts only without a type
    [InlineData("b", null, null)] // two entries, also if only one of them is in the ICD
    [InlineData("c", null, null)] // not in the ICD
    [InlineData("a.b", null, null)]
    public void Finds_the_message_by_its_address_in_the_shared_file(string key, string? type, string? expected)
    {
        var registry = new ProtoTypeRegistry(IcdPackage.Load(Nupkg), Configuration(SharedFile));
        Assert.Equal(expected, registry.Resolve("bakery", key, type, out var reason)?.Name);
        Assert.Equal(expected == null, reason != null);
    }

    [Theory]
    [InlineData("\"Port\": \"5673\"", "\"Port\": \"many\"", "$.Port")]
    [InlineData("\"UseRecovery\": \"true\"", "\"UseRecovery\": \"maybe\"", "UseRecovery")]
    [InlineData("\"Name\": \"bakery\"", "\"Name\": \"other\"", "The exchange \"bakery\"")]
    [InlineData("test.v1.Start", "oven.v1.OvenReading", "oven.v1.OvenReading is more than once")]
    [InlineData("{", "", "cannot be used")]
    public void Says_what_is_wrong_in_the_shared_file(string part, string wrong, string expected)
    {
        var error = Assert.Throws<InvalidDataException>(() => Configuration(SharedFile.Replace(part, wrong)));
        Assert.Contains(expected, error.Message);
        Assert.DoesNotContain("secret", error.Message);
    }

    [Fact]
    public void Identity_and_category_come_from_the_package()
    {
        Assert.Equal(("SampleIcd", "1.2.3"), (Registry.IcdName, Registry.IcdVersion));
        Assert.Equal("oven", Registry.Find("OvenReading")!.Category);
    }

    [Theory]
    [InlineData("icd.oven", "oven.reading", null, "OvenReading")]
    [InlineData("other", "oven.reading", null, null)] // another exchange
    [InlineData("icd.test", "everything.7", null, "Everything")] // wildcard in the ICD
    [InlineData("icd.test", "everything.7.8", null, null)]
    [InlineData("icd.shared", "command", null, null)] // ambiguous
    [InlineData("icd.shared", "command", "Stop", "Stop")]
    [InlineData("icd.shared", "command", "test.v1.Start", "Start")]
    [InlineData("other", "x", "type.googleapis.com/oven.v1.OvenReading", "OvenReading")]
    [InlineData("other", "status.NoAddress", null, "NoAddress")] // name in the routing key
    [InlineData("other", "x", "Dough", null)] // a structure
    public void Finds_the_message(string exchange, string key, string? type, string? expected)
    {
        var message = Registry.Resolve(exchange, key, type, out var reason);
        Assert.Equal(expected, message?.Name);
        Assert.Equal(expected == null, reason != null);
    }

    [Fact]
    public void Decodes_every_kind_of_field()
    {
        var sent = new Everything
        {
            Big = long.MaxValue, Data = ByteString.CopyFrom(1, 2), Numbers = { 1, 2 }, Inners = { new Everything.Types.Inner { Value = 5 } },
            ByName = { ["a"] = new Everything.Types.Inner { Value = 6 } }, Text = "x", Color = Everything.Types.Color.Red,
            Time = Timestamp.FromDateTime(DateTime.UnixEpoch), Any = Any.Pack(new OvenReading { Temperature = 3 }), Wrapped = 9,
            Child = new Everything { Maybe = 0 },
        };
        var json = JsonDocument.Parse(Registry.Decode(Registry.Find("Everything"), sent.ToByteArray())).RootElement;
        Assert.Equal("9223372036854775807", json.GetProperty("big").GetString());
        Assert.Equal(0, json.GetProperty("small_number").GetInt32()); // zero is not on the wire, but is shown
        Assert.Equal(6, json.GetProperty("by_name").GetProperty("a").GetProperty("value").GetInt32());
        Assert.Equal("x", json.GetProperty("text").GetString());
        Assert.False(json.TryGetProperty("inner", out _));
        Assert.False(json.TryGetProperty("maybe", out _));
        Assert.Equal(0, json.GetProperty("child").GetProperty("maybe").GetInt32());
        Assert.Equal("COLOR_RED", json.GetProperty("color").GetString());
        Assert.Equal("1970-01-01T00:00:00Z", json.GetProperty("time").GetString());
        Assert.Equal(3, json.GetProperty("any").GetProperty("temperature").GetDouble());
        Assert.Equal(9, json.GetProperty("wrapped").GetInt32());
    }

    [Fact]
    public void Structure_tree_shows_types_units_and_enum_values()
    {
        var schema = new IcdSchemaProvider(Registry);
        var report = schema.GetSchema("OvenReading").Children.ToDictionary(c => c.Name);
        Assert.Equal("°C, 0 … 350", report["temperature"].Note);
        Assert.Equal("°C, -20 … 90", report["dough"].Children[0].Note);
        Assert.True(report["mode"].IsEnum);
        Assert.Contains(report["mode"].Children, v => v is { Name: "OVEN_MODE_BAKE", Type: "= 1" });

        var all = schema.GetSchema("Everything").Children.ToDictionary(c => c.Name);
        Assert.Equal("map<string, Inner>", all["by_name"].Type);
        Assert.Equal("value", all["by_name"].Children.Single().Name);
        Assert.Equal("repeated int32", all["numbers"].Type);
        Assert.Equal("string (oneof choice)", all["text"].Type);
        Assert.Equal("optional int32", all["maybe"].Type);
        Assert.Empty(all["child"].Children); // recursion stops
        Assert.Null(schema.GetSchema("Dough"));
    }

    [Fact]
    public void Traffic_that_cannot_be_decoded_is_still_recorded()
    {
        var stats = new MessageStatsService(new MonitorAnalysisConfig());
        var handler = new CaptureHandler(Registry, stats, new MonitorAnalysisConfig(), null!);
        handler.Handle("icd.oven", "oven.reading", null, new byte[] { 0x0A, 0xFF });
        handler.Handle("other", "x.y", null, new byte[] { 1, 0xAB });
        var damaged = stats.GetLatest("OvenReading");
        Assert.Null(damaged.Json);
        Assert.NotNull(damaged.DecodeError);
        Assert.Equal("01 AB", stats.GetLatest("x.y").BodyHexPreview);
    }

    [Fact]
    public async Task A_new_package_replaces_the_stored_one_only_if_it_is_valid()
    {
        var folder = Directory.CreateTempSubdirectory().FullName;
        var service = new IcdPluginService(folder);
        Assert.Null(service.LoadStored());

        await using (var good = File.OpenRead(Nupkg)) await service.SaveNupkgAsync(good);
        Assert.Equal("SampleIcd", service.LoadStored()!.Name);

        var noProto = new MemoryStream();
        using (var zip = new ZipArchive(noProto, ZipArchiveMode.Create, leaveOpen: true))
        {
            using (var nuspec = new StreamWriter(zip.CreateEntry("x.nuspec").Open())) nuspec.Write("<package><metadata><id>x</id><version>1</version></metadata></package>");
            zip.CreateEntryFromFile(typeof(FactAttribute).Assembly.Location, "lib/net10.0/xunit.core.dll");
        }
        noProto.Position = 0;
        await Assert.ThrowsAsync<InvalidDataException>(() => service.SaveNupkgAsync(noProto));
        await Assert.ThrowsAsync<InvalidDataException>(() => service.SaveNupkgAsync(new MemoryStream([1, 2, 3])));

        Assert.Equal("SampleIcd", service.LoadStored()!.Name);
        Assert.Equal(["icd.nupkg"], Directory.GetFiles(folder).Select(Path.GetFileName)); // no temporary files stay
        Directory.Delete(folder, true);
    }
}
