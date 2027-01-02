# Proto Monitor

Shows the live RabbitMQ traffic of a system whose messages are defined in Protocol Buffers: a list of the messages, the decoded content, a LOG of each message, and graphs of the rates. It runs on Windows, on Linux and as a Docker container.

The ICD is a NuGet package, as [proto-icd](https://github.com/olugashi/proto-icd) exports it. You load it in the app, and can replace it at any time without a new build.

![Proto Monitor](docs/images/overview.png)

The [user guide](docs/user-guide.md) describes every option in the app, with pictures.

## Download

Each [release](https://github.com/olugashi/proto-monitor/releases) has three files. They contain everything, and need no .NET and no network.

| File | For |
| --- | --- |
| `ProtoMonitor-Setup.exe` | Windows. Needs no administrator rights. It is not signed, so Windows can show a warning |
| `ProtoMonitor-linux-x64.tar.gz` | Linux (x64). Unpack it, and start `./ProtoMonitor/ProtoMonitor` |
| `ProtoMonitor-docker.tar.gz` | The Docker image for Linux. Load it with `docker load -i ProtoMonitor-docker.tar.gz` |

## Start on Windows or Linux

The program opens the browser at <http://127.0.0.1:5000>. Only this computer can connect. Without settings, it looks for RabbitMQ on this computer. To change this, put one or both of these files into the folder for the settings, and start the program again:

- `RmqConfiguration.json`: the [JSON file that your programs share](#the-shared-json-file)
- `settings.json`: any of the [settings](#settings), such as `{ "RABBIT_HOST": "rabbitmq.example" }`

| System | Folder for the settings |
| --- | --- |
| Windows | `%LOCALAPPDATA%\proto-monitor`. The Start menu has the shortcut **Settings folder** |
| Linux | `~/.local/share/proto-monitor` |

The ICD is stored there too. An update keeps the folder, and so does removing the program. The environment variable `PROTO_MONITOR_DATA` sets another folder. Close the window of the program to stop it.

## Start with Docker

```sh
docker compose up --build -d
```

With the image from a release, use `--no-build` instead of `--build`.

First tell it where RabbitMQ is, in `docker-compose.yml`: give it the [JSON file that your programs share](#the-shared-json-file), or set `RABBIT_HOST`, `RABBIT_PORT`, `RABBIT_USER` and `RABBIT_PASS`. Then open <http://localhost:5000>.

## Load the ICD

1. In proto-icd, export the project to C# and build it. This creates `dist/<Name>.<version>.nupkg`.
2. In Proto Monitor, open the menu and choose **Load ICD…**, then choose the file.

The app checks the package, restarts, and opens again with the new ICD. A package that is not valid is refused, and the current ICD stays.

The `.proto` files are not needed: the package contains the complete definition of the messages, and the units and ranges. Packages of proto-icd 0.5.0 and older also contain the addresses. For newer ones, the exchanges come from the [shared JSON file](#the-shared-json-file) or the [settings](#what-is-captured).

A NuGet package contains code, and the app runs it. Load only packages that you trust, and do not open the port to a network that you do not trust. The app has no login.

## Which messages are shown

- **Messages of the ICD:** those that are sent on their own, also if none was received yet. Structures are not in the list. They appear inside the messages that use them. In an exported package, a message that is sent has the comment line `Kind: message`. In packages of proto-icd 0.5.0 and older, it has a source, a target, a rate, an exchange or a routing key instead.
- **Other traffic:** a received message that is not in the ICD appears with its AMQP type or routing key, and its first bytes.

## How a message is recognized

Protocol Buffers does not write the type of a message into its content. The monitor uses the first of these that gives one message:

1. the AMQP property `type`, if it is the name of the message, such as `OvenReading` or `oven.v1.OvenReading`
2. only without that property: the exchange and routing key in the [shared JSON file](#the-shared-json-file), if exactly one entry of `Messages` has them
3. the exchange and routing key in the ICD, if a package of proto-icd 0.5.0 or older has them. The routing key can contain `*` and `#`
4. the last part of the routing key, if it is the name of a message, such as `status.OvenReading`

Newer packages have no addresses, so the sender should set the property `type`, or the shared file should list the message.

## What is captured

The monitor receives a copy of the traffic of every exchange in the shared JSON file and in the settings, and of those that an older ICD package names. It has its own temporary queue, so it takes no message away from the system. It creates no exchange: one that does not exist yet is captured as soon as it appears.

- To add exchanges, list them under `Capture:Bindings`. See the example in `docker-compose.yml`.
- For a direct exchange, only the routing keys in the ICD and in the settings are captured.
- Messages that are sent directly to a queue, without an exchange, cannot be captured.

## The shared JSON file

The programs of a system can share one file with the broker, the exchanges and the address of each message. There is an [example](https://github.com/olugashi/proto-icd/blob/main/examples/rabbitmq-csharp/RmqConfiguration.json) in proto-icd. Set its path in `Capture:ConfigurationFile`. The file is optional, and is read when the monitor starts.

| Part | Use in the monitor |
| --- | --- |
| `HostName`, `Port`, `VirtualHost`, `Username`, `Password` | The connection |
| `AdditionalConfiguration` | `SleepBeforePerformingRecoveryInMilliseconds`: the time before the next attempt to connect. If `UseRecovery` is false, the monitor does not connect again |
| `Exchanges` | All of them are captured |
| `Messages` | The address of each message. `Type` is the full name in the ICD, such as `oven.v1.OvenReading` |

- Other parts are ignored. The monitor never receives from the `Queues` in the file: they belong to your programs.
- The settings of the monitor win over the file. `RMQ_HOSTNAME`, `RMQ_USERNAME` and `RMQ_PASSWORD` replace the values of the file. Do not save a real password in it.
- If the file has an error, the monitor does not start, and the log says what is wrong.

## Settings

They are in `ProtoMonitor.API/appsettings.json`. An environment variable replaces a value, such as `MonitorAnalysis__HistoryBufferSize=1000`.

| Setting | Meaning |
| --- | --- |
| `RABBIT_HOST`, `RABBIT_PORT`, `RABBIT_USER`, `RABBIT_PASS` | Connection to RabbitMQ |
| `Capture:ConfigurationFile` | Path of the [shared JSON file](#the-shared-json-file) |
| `Capture:VirtualHost` | Virtual host. Without it, the one in the shared file, or `/` |
| `Capture:Bindings` | Exchanges to capture, each with `Exchange` and `RoutingKey`. The default key `#` receives everything from a topic or fanout exchange |
| `MonitorAnalysis:HistoryBufferSize` | Messages kept in memory for each type |
| `MonitorAnalysis:RateWindowSeconds` | Time over which the rate is calculated |

## Development

Needs the .NET 10 SDK and Node.js 22.

```sh
dotnet run --project ProtoMonitor.API
```

```sh
cd client
npm install
npm run dev
```

The UI is then at <http://localhost:5173>.

```sh
dotnet test tests/ProtoMonitor.Tests
npm test --prefix client
```

`node build/package.mjs win-x64` or `linux-x64` creates the program for users in `artifacts/ProtoMonitor`. CI turns it into the files of a release, and tests each of them. To publish a version, set it in `Directory.Build.props`, describe it in `CHANGELOG.md`, and start the **Release** workflow.

The build of the tests also creates an ICD to try the app with, `tests/Bakery/dist/Bakery.1.0.0.nupkg`.

| Folder | Content |
| --- | --- |
| `ProtoMonitor.API` | REST API, SignalR and web server |
| `ProtoMonitor.Component/Proto` | ICD package, messages and decoding |
| `ProtoMonitor.Component/RabbitMQ` | Capture |
| `ProtoMonitor.Component/Stats` | Counters, rates and history |
| `client` | Web UI |
| `tests` | Tests and sample ICDs |

In a closed network, the build needs the npm and NuGet packages from your own feeds. Put a `nuget.config` next to the `Dockerfile`, and set the npm registry in `client/.npmrc`. You can also build the image elsewhere and move it with `docker save` and `docker load`.

## License

[Apache License 2.0](LICENSE)
