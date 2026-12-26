---
title: Releasing
description: How release-please cuts a version and publishes it to npm, why commit messages must parse, and how to recover a failed publish.
---

Releases are automated. Every merge to `main` runs
[release-please](https://github.com/cuongtranba/kanna/blob/main/.github/workflows/release-please.yml),
which keeps a release pull request open with the next version and changelog.
Merging that pull request tags the version, creates the GitHub release, compiles the
server for every platform, and publishes `@cuongtran001/kanna` to npm with a
provenance attestation.

## Commit messages decide the version

The next version is computed from the
[Conventional Commit](https://www.conventionalcommits.org/) messages since the
last tag: `feat` is a minor bump, `fix` a patch, and a breaking change a major.

A commit release-please **cannot parse is dropped**, from the changelog and from
the version calculation, and the workflow still passes. The common trigger is a
body line that starts with `word(` and opens another `(` before closing the
first, which the parser reads as a new header, for example a line beginning with
`calc(2 * var(--x))`. Indent it with a bullet or
put a word in front of it.

The `commit-msg` hook (`bun run setup:hooks`) and the `commit-messages` CI job
run the same parser release-please uses, over every commit in a pull request and
over its title. Check a range by hand with:

```bash
bun run check:commits --range origin/main..HEAD
```

## Recovering a failed publish

If a `server-build` or `publish` job fails, the version is tagged on GitHub but missing
from npm. For a flaky runner, **Re-run failed jobs** on that workflow run is enough.
**Re-running the whole workflow does not fix it**: release-please reports that no
release was created, so everything after it is skipped. Publish the existing tag instead:

```bash
gh workflow run release-please.yml -f tag=v1.32.0
```

That rebuilds and publishes from the tag through CI, so the package keeps its
provenance signature. A local `npm publish` would not, and `package.json` is `private`
so that one cannot publish the source by mistake.

## The server executables

npm gets five versions of the one package per release, published in this order:

| Version | dist-tag | Contents |
| --- | --- | --- |
| `X.Y.Z-darwin-arm64`, `-darwin-x64`, `-linux-arm64`, `-linux-x64` | the platform name | The native executable, with the web client embedded, and a dependency on that platform's `claude` |
| `X.Y.Z` | `latest` | `bin/kanna`, a shell launcher, with the four versions above as optional dependencies |

npm and Bun install only the one that matches the machine. The launcher goes last, so
`latest` never names an executable npm does not have, and a second run skips the
versions that are already there.

`server-build.yml` compiles on one runner per platform, because Bun's ahead-of-time
compiler cannot target another one. Each runner then installs the packed tarballs with
Bun and with npm from a local registry and runs `bun run verify:server`: the launcher
starts with no `kanna` on `PATH`, the server serves its embedded client and stops
cleanly, and a plugin compiles, runs and answers with no Bun on `PATH`. A pull request
runs the same workflow. If any platform fails, nothing is published.

There is no build that runs from source or under the JIT. `scripts/aot-build.ts` fails
when Bun did not compile ahead of time, and `scripts/build-server.ts` removes the JIT
and the `bun` command line from the executable. To reproduce it for your platform:

```bash
bun run build
bun run scripts/npm-packages.ts
bun run verify:server
```

**When a release ships a bad executable**, fix it and release again: installs only move
to a newer version by themselves. Until then a user can press **Rollback** in
**Settings → Changelog**.

## The command-line beacon binaries

`beacon-build.yml` compiles the command-line beacon ahead of time on five
runners, one per platform, because Bun's ahead-of-time compiler cannot target
another platform. Each runner then runs `bun run verify:beacon` against the
executable it built: pairing, every request type, file transfer, crash recovery
and self-update from an older beacon. A pull request runs the same workflow, so
a release ships only what a pull request proved. If any platform fails, the
release gets no beacon binaries at all, and paired beacons stay on their current
version.

The compiler is the `packageManager` version in `package.json`. A Bun older than
1.5.0 accepts `--aot`, ignores it and exits 0, so `scripts/aot-build.ts`
inspects the executable and fails when it was not compiled ahead of time.

To reproduce locally, for the platform you are on:

```bash
bun run scripts/build-beacon.ts
bun run verify:beacon
```

Two more jobs in `release-please.yml` attach beacons to the release: the Windows 7
beacon, built with Go 1.20 from `apps/beacon-win7/`, and the desktop beacon app
for Windows and macOS.

**When a release ships a bad beacon.** Delete its `kanna-beacon-*` files from the
GitHub release so no more beacons pick it up, then fix the problem and release
again. Beacons only move to a newer version, so replacing the files of a
published release does not repair a machine that already updated. If you revert a
change instead, keep `packageManager` at Bun 1.5.0 or newer: beacons built with
Bun 1.3.11 lose operations and cannot send a file above 8 MiB.

## How the publish authenticates

The `publish` job uses npm **Trusted Publishing** (OIDC), not a stored token.
On npmjs.com, `@cuongtran001/kanna` trusts GitHub Actions runs of
`cuongtranba/kanna` from the workflow file `release-please.yml`; the job's
`id-token: write` permission lets npm (11.5.1 or newer) swap the run's OIDC token
for a short-lived publish token. Nothing expires, and no `NPM_TOKEN` secret is read.

An `E404 Not Found` on `PUT https://registry.npmjs.org/@cuongtran001%2fkanna`
means npm did not accept the run as the trusted publisher. Check the package's
Trusted Publisher settings on npmjs.com (owner, repository and workflow file name
must match exactly), and check that the publish ran from `release-please.yml`.
Then publish the tag again as above.
