# Portal

Portal is a command-line tool for browsing the [Utility Factory registry](https://github.com/leecmn20-em/utility-factory/blob/main/registry.json) and the [Agent Factory marketplace](https://github.com/leecmn20-em/agent-factory/blob/main/.agents/plugins/marketplace.json).

## Install

With Node.js 22.12.0 or later installed, use npm to install Portal.

```sh
npm install -g @leecmn20-em/portal
emp --version
```

## Browse utilities

Run `emp utility list` to see available utilities. Use a name from the list with `emp utility info <name>` to see its details. Both commands require an internet connection.

## Browse agent plugins

Run `emp agent list` to see available plugins. Use `emp agent info <name>` to see a plugin's version, description, available usage details, and installation commands for Codex and Claude Code. Both commands fetch current metadata from Agent Factory and require an internet connection.

## Build from source

```sh
npm ci
npm run build
node dist/index.js --help
```
