# Proto Monitor

Shows the live RabbitMQ traffic of a system whose messages are defined in Protocol Buffers: a list of the messages, the decoded content, a LOG of each message, and graphs of the rates. It runs as one Docker container.

The ICD is a NuGet package, as [proto-icd](https://github.com/olugashi/proto-icd) exports it. You load it in the app, and can replace it at any time without a new build.

![Proto Monitor](docs/images/overview.png)

The [user guide](docs/user-guide.md) describes every option in the app, with pictures.

## Start

```sh
docker compose up --build -d
```

Set the address of RabbitMQ in `docker-compose.yml` first (`RABBIT_HOST`, `RABBIT_PORT`, `RABBIT_USER`, `RABBIT_PASS`). Then open <http://localhost:5000>.

## Load the ICD

1. In proto-icd, export the project to C# and build it. This creates `dist/<Name>.<version>.nupkg`.
2. In Proto Monitor, open the menu and choose **Load ICD…**, then choose the file.

The app checks the package, restarts, and opens again with the new ICD. The container needs a restart policy for this, such as `unless-stopped` in `docker-compose.yml`. A package that is not valid is refused, and the current ICD stays.

The `.proto` files are not needed: the package contains the complete definition of the messages, and the units and ranges. Packages of proto-icd 0.5.0 and older also contain the addresses. For newer ones, [set the exchanges](#what-is-captured) in the settings.

A NuGet package contains code, and the app runs it. Load only packages that you trust, and do not open the port to a network that you do not trust. The app has no login.

## Which messages are shown

- **Messages of the ICD:** those that are sent on their own, also if none was received yet. Structures are not in the list. They appear inside the messages that use them. In an exported package, a message that is sent has the comment line `Kind: message`. In packages of proto-icd 0.5.0 and older, it has a source, a target, a rate, an exchange or a routing key instead.
- **Other traffic:** a received message that is not in the ICD appears with its AMQP type or routing key, and its first bytes.

## How a message is recognized

Protocol Buffers does not write the type of a message into its content. The monitor uses the first of these that gives one message:

1. the AMQP property `type`, if it is the name of the message, such as `OvenReading` or `oven.v1.OvenReading`
2. the exchange and routing key in the ICD, if an older package has them. The routing key can contain `*` and `#`
3. the last part of the routing key, if it is the name of a message, such as `status.OvenReading`

Newer packages have no addresses, so the sender should always set the property `type`.

## What is captured

The monitor receives a copy of the traffic of every exchange in the settings, and of those that an older ICD package names. It has its own temporary queue, so it takes no message away from the system. It creates no exchange: one that does not exist yet is captured as soon as it appears.

- Add the exchanges under `Capture:Bindings`. See the example in `docker-compose.yml`.
- For a direct exchange, only the routing keys in the ICD and in the settings are captured.
- Messages that are sent directly to a queue, without an exchange, cannot be captured.

## Settings

They are in `ProtoMonitor.API/appsettings.json`. An environment variable replaces a value, such as `MonitorAnalysis__HistoryBufferSize=1000`.

| Setting | Meaning |
| --- | --- |
| `RABBIT_HOST`, `RABBIT_PORT`, `RABBIT_USER`, `RABBIT_PASS` | Connection to RabbitMQ |
| `Capture:VirtualHost` | Virtual host |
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

The UI is then at <http://localhost:5173>. Without Docker, start the server again yourself after you load an ICD.

```sh
dotnet test tests/ProtoMonitor.Tests
npm test --prefix client
```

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
