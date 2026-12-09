# Portal

Portal is a command-line tool for browsing the [Utility Factory registry](https://github.com/leecmn20-em/utility-factory/blob/main/registry.json) and the [Agent Factory marketplace](https://github.com/leecmn20-em/agent-factory/blob/main/.agents/plugins/marketplace.json).

## Install

With Node.js 22.12.0 or later installed, use npm to install Portal.

```sh
npm install -g @leecmn20-em/portal
em-p --version
```

The `em-portal` command also runs Portal.

## Browse utilities

Run `em-p utility list` to see available utilities. Use a name from the list with `em-p utility info <name>` to see its details. Both commands require an internet connection.

Run `em-p utility --version` or `em-p utility -v` to see installed versions in the current directory and the user-global utility directory. Append a utility name to see only that utility, for example `em-p utility --version bom-editor`. This uses local installation records.

## Browse agent plugins

Run `em-p agent list` to see available plugins. Use `em-p agent info <name>` to see a plugin's version, description, available usage details, and installation commands for Codex and Claude Code. Both commands fetch current metadata from Agent Factory and require an internet connection.

## Build from source

```sh
npm ci
npm run build
node dist/index.js --help
```
