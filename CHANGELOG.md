# Changelog

This project follows [Semantic Versioning](https://semver.org/).

## 0.1.0 - 2027-01-02

The first release. Proto Monitor shows the live RabbitMQ traffic of a system whose messages are defined with [proto-icd](https://github.com/olugashi/proto-icd).

- It can be installed on Windows with one setup file, and runs on Linux without Docker. Both contain everything and need no network.
- An ICD is loaded in the app, as the NuGet package that proto-icd exports. The monitor then starts again by itself.
- It reads the JSON file that the programs of a system share, with the broker, the exchanges and the address of each message.
- It loads packages of proto-icd 0.5.0 and older, and of newer versions, which have no addresses.
