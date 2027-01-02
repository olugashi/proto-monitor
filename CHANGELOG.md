# Changelog

This project follows [Semantic Versioning](https://semver.org/).

## Unreleased

- The monitor can be installed on Windows with one setup file, and runs on Linux without Docker. Both contain everything and need no network.
- After loading an ICD, the monitor starts again by itself. It no longer needs a restart policy of Docker.
- The monitor reads the JSON file that the programs of a system share, with the broker, the exchanges and the address of each message.
- Packages of proto-icd after version 0.5.0, which have no addresses, can be loaded.
