---
title: Self-update
description: How the in-app Update button installs a new version, the two update strategies, and how to override the install command.
---

**Settings → Changelog** lists the releases. **Update** on the latest one installs
it and restarts the server; the open page reconnects to the fresh build by itself.
**Rollback** on an earlier release installs that one instead (supervisor mode only).
**Re-deploy** runs the install and restart again even when there is nothing newer.

What "install" means depends on how you run Kanna, and `KANNA_RELOADER` picks it
at startup:

| `KANNA_RELOADER` | Checks | Installs and reloads | For |
| --- | --- | --- | --- |
| unset or `supervisor` | the npm registry for `@cuongtran001/kanna` | installs `@latest` globally, then the supervisor restarts Kanna | an npm or Bun global install (the default) |
| `pm2` | `git fetch`, comparing `HEAD` with `origin/main` | `git pull --ff-only`, `bun install` if `bun.lock` or `package.json` changed, `bun run build` (client and executable), then the server exits and pm2 restarts it | running from a git checkout |

Any other value is refused at startup.

## Update on start

Every time Kanna starts it also asks the npm registry for the latest version,
installs it if it is newer, and restarts into it before serving. If the check or
the install fails, it logs a warning and starts the version you have.

Set `KANNA_DISABLE_SELF_UPDATE=1` to skip this, for example to stay on a version
you rolled back to. The buttons in **Settings → Changelog** still work.

## Supervisor mode (default)

The `kanna` command runs the server as a child process. When an update is
installed the child exits with a dedicated restart code and the supervisor starts
it again on the new code. Because the restart happens inside Kanna, the button
works under any process host: pm2, systemd, Docker, `screen`, or a plain shell.

The first start runs the `kanna` you launched, whatever is on `PATH`. After an update
the supervisor starts the `kanna` on `PATH`, where the package manager puts the new
version, or the one you launched when `PATH` has none.

The package manager is detected from where the Kanna executable is installed:

| Executable path | Install command |
| --- | --- |
| any path containing `/.bun/` | `bun install -g` |
| any path containing `/pnpm/` | `pnpm add -g` |
| any path containing `/.yarn/` | `yarn global add` |

For any other path, or when the detected manager is not on `PATH`, Kanna uses the
first of bun, npm, pnpm and yarn that is.

### Versions that run from source

Older releases were TypeScript run by Bun, under a `bin/kanna` that starts with
`#!/usr/bin/env bun`. Now every release is a native executable compiled ahead of time,
and there is no source build beside it. An older install moves over through a normal
update, and **Rollback** to one of those releases
still works as long as Bun is on your `PATH`.

A wrapper that started `bun …/src/server/cli.ts` itself must start the package's
`bin/kanna` instead, which works for both kinds of release.

### Override the install command

Set `KANNA_UPDATE_COMMAND` to replace the install step entirely, for a custom
installer, a wrapper script, or a container pull. `{package}` and `{version}`
are substituted, and the result runs through `sh -c`:

```bash
KANNA_UPDATE_COMMAND="npm install -g {package}@{version}" kanna
KANNA_UPDATE_COMMAND="my-deploy-hook && npm install -g {package}@{version}" kanna
```

## pm2 mode (git checkout)

For a checkout you run under pm2, set `KANNA_RELOADER=pm2` and point
`KANNA_REPO_DIR` at the checkout. Kanna refuses to start in pm2 mode without
`KANNA_REPO_DIR`, so a misconfiguration fails loudly rather than silently doing
nothing. Set `KANNA_DISABLE_SELF_UPDATE=1` too, or the
[update on start](#update-on-start) installs the npm package beside your checkout.

The build needs the Bun version in `packageManager` or newer; an older Bun cannot
compile ahead of time, and the build says so and fails.

If any step fails, the UI shows the error with the tail of its output and the
old build keeps serving.

`scripts/deploy.sh` sets all three variables for you; see
[Cloudflare tunnel](/guides/ops/cloudflare-tunnel/) for the full macOS recipe and
[Deploy with pm2](/guides/ops/pm2/) for an npm install under pm2.

## Adding another strategy

The checker and the reloader are two small interfaces in
`src/server/update-strategy.ts`, selected in `createUpdateStrategy`. A new
mechanism (a Docker image pull, a systemd unit) is a new branch there; nothing in
the update manager, the server or the client has to change.
