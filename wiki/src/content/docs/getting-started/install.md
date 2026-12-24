---
title: Install
description: Install Kanna globally with Bun or npm.
---

Kanna ships on npm as `@cuongtran001/kanna`: a small launcher plus one native executable
for your machine, compiled ahead of time. Kanna itself runs without Bun or Node; you only
need a package manager to install and update it.

## Requirements

- macOS or Linux with glibc, on arm64 or x64 (Windows, and musl systems such as Alpine, are not supported)
- [Bun](https://bun.sh) (`curl -fsSL https://bun.sh/install | bash`), npm, or pnpm to install it
- Bun on your `PATH` if you install a Kanna plugin that has its own `package.json`
- Credentials for at least one provider:
  - **Claude** — a Claude OAuth token, added in [Settings → Providers](/getting-started/oauth-pool-setup/)
  - **Codex** — a working `codex` CLI login
  - **Antigravity** — `agy` v1.5.9 or newer on your `PATH`, logged in (run `agy` once, or `agy acp --login`)
  - **OpenRouter** — an OpenRouter API key

## Install

```bash
bun install -g @cuongtran001/kanna   # or: npm install -g @cuongtran001/kanna
```

The executable is an optional dependency, so do not install with `--omit=optional` or
`--no-optional`. If `kanna` says that no executable was installed, install it again
without that flag.

## Run

From any directory:

```bash
kanna
```

Kanna opens in your browser at [`localhost:3210`](http://localhost:3210).

Everything is configured with flags — `kanna --help` lists them. The common ones
are `--port`, `--password` and `--remote`; see
[Self-host basics](/guides/ops/self-host/) if you are exposing the instance.

Your data lives in `~/.kanna`.

## Update

```bash
bun install -g @cuongtran001/kanna@latest
```

Kanna also installs a newer version by itself when it starts, and
**Settings → Changelog** has an **Update** button — see
[Self-update](/guides/ops/self-update/).

## Uninstall

```bash
bun remove -g @cuongtran001/kanna
```
