# Portal

Portal is a command-line tool for browsing the [utility-factory registry](https://github.com/leecmn20-em/utility-factory/blob/main/registry.json).

## Install

With Node.js 22.12.0 or later installed, use npm to install Portal.

```sh
npm install -g @leecmn20-em/portal
emp --version
```

## Browse utilities

Run `emp utility list` to see available utilities. Use a name from the list with `emp utility info <name>` to see its details. Both commands require an internet connection.

## Build from source

```sh
npm ci
npm run build
node dist/index.js --help
```
