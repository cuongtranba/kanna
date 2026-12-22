---
title: Beacons — pair a machine
description: Install the kanna-beacon daemon, pair it with Kanna, grant it scope, keep it updated, and revoke it.
---

A **beacon** is a small companion daemon you install on a machine **you own**.
It dials out to your Kanna server, and lets the agent read files, and
optionally run commands, on that machine — inside limits you set. This replaces
the manual browser upload step when you reach Kanna over a Cloudflare tunnel
and your files live on another computer.

A beacon is **not remote control**. It does nothing until you pair it, it can
touch nothing you have not granted, and you can revoke it at any time.

This guide is the setup. For the tools a beacon gives the agent and how each
call is checked, see the [Beacons feature page](/features/beacons/).

## Prerequisite: set a Kanna password

Beacons work **only on a Kanna install that has a password set**. Without one,
pairing is refused and the server rejects every beacon connection. A beacon can
run commands on your machine, so whoever can sign into Kanna is trusted with
that power; a password is the minimum bar for that.

Set the password in Settings before you begin.

## Install

### The Kanna Beacon app (recommended)

Download **Kanna Beacon** for your computer from the
[latest release](https://github.com/cuongtranba/kanna/releases/latest)
(`win-x64-KannaBeacon-Setup.zip` on Windows: unzip it and run
`Kanna Beacon-Setup.exe`), then open it.
It is a small window plus a tray icon (menu bar on macOS); there is nothing to
type into a terminal. The window follows your system language (English or
Vietnamese) and your light or dark theme.

The app is **not code-signed yet**. On Windows, SmartScreen may say "Windows
protected your PC": choose **More info**, then **Run anyway**. On macOS, see
[macOS first run](#macos-first-run-gatekeeper) below. Only do this for a copy
you downloaded from the official release.

### The command-line beacon

For servers and scripts, the same beacon ships as a single binary:

- **Installer script** (macOS and Linux):

  ```sh
  curl -fsSL https://raw.githubusercontent.com/cuongtranba/kanna/main/scripts/install-beacon.sh | sh
  ```

  It downloads the right binary from the latest GitHub release, verifies it
  against the release `SHA256SUMS`, and installs `kanna-beacon` into
  `~/.local/bin`. Set `KANNA_BEACON_VERSION`, `KANNA_BEACON_REPO` or
  `KANNA_BEACON_BIN_DIR` to override the release, source repo or install
  directory, and `KANNA_BEACON_BUILD=jit` to install the
  [fallback build](#the-fallback-build). If `~/.local/bin` is not on your `PATH`, add it or run the binary
  by its full path.

- **Download by hand** from the release page: `kanna-beacon-darwin-arm64`,
  `kanna-beacon-darwin-x64`, `kanna-beacon-linux-x64`, `kanna-beacon-linux-arm64`
  or `kanna-beacon-windows-x64.exe`, together with `SHA256SUMS`. Verify the
  checksum, rename the file to `kanna-beacon`, and mark it executable.

- **Windows 7 / 8.1 only:** `kanna-beacon-tray-win7-x64.exe`,
  `kanna-beacon-tray-win7-x86.exe`, `kanna-beacon-win7-x64.exe` and
  `kanna-beacon-win7-x86.exe`, checked against `SHA256SUMS-win7`. See
  [Windows 7](#windows-7) below.

The command-line beacon has no window. Run it from a terminal (PowerShell on
Windows). Opened by double-click on Windows, it prints its usage and a link to
the app, then waits for Enter instead of closing at once.

The app and the CLI share one identity on a machine (`~/.kanna-beacon`), so pair
with one of them, not both.

### The fallback build

The command-line beacon is compiled ahead of time to machine code, which makes
it start faster and use less memory. The Bun compiler that does this is still
experimental, so every release also carries the same version built the older way,
with a `-jit` suffix: `kanna-beacon-darwin-arm64-jit`,
`kanna-beacon-darwin-x64-jit`, `kanna-beacon-linux-x64-jit`,
`kanna-beacon-linux-arm64-jit` and `kanna-beacon-windows-x64-jit.exe`. Both
builds do the same things and share the same pairing.

If the normal build misbehaves on a machine, switch that machine over:

1. Stop the running beacon.
2. Install the fallback over it:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/cuongtranba/kanna/main/scripts/install-beacon.sh | KANNA_BEACON_BUILD=jit sh
   ```

   On Windows, download `kanna-beacon-windows-x64-jit.exe`, check it against
   `SHA256SUMS` and put it in place of the old file.
3. Start it with `KANNA_BEACON_AUTO_UPDATE=disabled` in its environment. The
   pairing and scope are kept.

Step 3 matters: an update always installs the normal build. For the same reason,
do not press **Update now** for this machine; run step 2 again after you update
Kanna. To return to the normal build, unset the variable and press **Update
now** once Kanna is newer, or run the installer without `KANNA_BEACON_BUILD`.

### Windows 7

The Kanna Beacon app and `kanna-beacon-windows-x64.exe` need Windows 10 or
newer; on Windows 7 the setup program fails with an `ntdll.dll` error. Windows 7
and 8.1 have a separate beacon instead, built from the same protocol:

1. **Pick the download.** `x64` is for 64-bit Windows, `x86` for 32-bit (see
   **Control Panel → System → System type**). The **tray** files
   (`kanna-beacon-tray-win7-x64.exe` or `kanna-beacon-tray-win7-x86.exe`) put an
   icon in the notification area; the others (`kanna-beacon-win7-x64.exe`,
   `kanna-beacon-win7-x86.exe`) are the command-line beacon. Check the file
   against `SHA256SUMS-win7`, for example with
   `certutil -hashfile kanna-beacon-tray-win7-x64.exe SHA256`.
2. **Run the tray file once.** Keep it somewhere permanent, such as
   `%LOCALAPPDATA%\Kanna Beacon`, then double-click it. It registers the
   `kanna-beacon:` link handler and shows **Not paired** in its menu.
3. **Pair.** The tray has no pairing window; the pairing starts in Kanna,
   under **Settings → Beacons → Pair a machine**, which shows a code that
   works once, for 5 minutes. Use whichever of these fits:
   - **Kanna is open on the Windows 7 computer:** click **Open in Kanna
     Beacon** and allow the browser to open it.
   - **Someone else runs Kanna** on another computer: they press the copy
     button next to the pairing command and send it to you (chat, email,
     TeamViewer). Copy their whole message on the Windows 7 computer, then in
     the tray menu choose **Pair from copied text...**. The tray finds the
     command, the `kanna-beacon://` link, or a Kanna address with a code
     anywhere in what you copied.
   - **Command line:** run `kanna-beacon-win7-x64.exe pair <kanna-url> <code>`
     and then `kanna-beacon-win7-x64.exe run`.

   The tray says when it is paired and shows **Online**. The pairing command
   carries the address the sender opened Kanna at, so they must open Kanna at
   an address the Windows 7 computer can reach; a command for `localhost` is
   refused with that explanation.
4. **Grant scope** in Kanna under **Settings → Beacons → Scope**. The tray has
   no scope window.

The tray menu has **Pair from copied text...**, **Start at login**, **Open
beacon folder**, **Unpair this machine** and **Quit**. It shares `%USERPROFILE%\.kanna-beacon` with every
other beacon, so a machine you later upgrade to Windows 10 stays paired.

Things to know:

- **Install Windows Management Framework 5.1.** Scripts run through
  `powershell.exe`, and Windows 7 ships PowerShell 2.0, which lacks most
  commands written today. WMF 5.1 brings PowerShell 5.1.
- **Not code-signed.** SmartScreen or your antivirus may warn; only run a copy
  from the official release whose checksum matches.
- **An older toolchain.** This beacon is built with Go 1.20, the last Go release
  that runs on Windows 7, and Go 1.20 no longer receives security fixes. It
  trusts the Windows certificate store first and falls back to a built-in copy
  of Mozilla's root certificates, so it reaches an HTTPS Kanna even on a
  machine that has not had certificate updates in years. Prefer a supported
  Windows where you can.

### macOS first run (Gatekeeper)

Phase 1 binaries are **not code-signed or notarized**, so macOS may refuse to
open a downloaded copy ("cannot be opened because the developer cannot be
verified"). The installer script downloads with `curl`, which normally avoids
the quarantine flag. If you downloaded the file in a browser, either:

- run `xattr -d com.apple.quarantine /path/to/kanna-beacon`, or
- try to open it once, then allow it under System Settings → Privacy & Security
  → "Open Anyway".

Only do this for a binary you downloaded from the official release and
checked against `SHA256SUMS`.

## Pair

1. In Kanna, open **Settings → Beacons** and choose **Pair a machine**. Kanna
   shows a short-lived one-time code with a countdown.
2. On the machine you are pairing:
   - **With the app:** click **Open in Kanna Beacon**. The app opens with the
     Kanna address and code filled in and asks you to confirm the address.
     Check it is your own Kanna, then choose **Connect**. If the link does not
     open the app, copy the command Kanna shows and paste it into the app's
     window instead.
   - **With the CLI:** run the command Kanna shows (use **Copy command**):

     ```sh
     kanna-beacon pair <kanna-url> <code>
     ```

     then start the daemon with `kanna-beacon run`.
3. The machine appears under Beacons as **Online**.

The code works once and expires after five minutes; if it lapses, mint a new
one. Pairing stores a private key on that machine. From then on the beacon
proves who it is by signing a challenge from the server, so there is no shared
password to leak.

## Naming a machine

A paired machine is listed under the hostname it reported when you paired it. To
give it a name you will actually type, open **Settings → Beacons**, press the
pencil next to the machine, and enter a **short name**. The hostname stays visible
under the new name.

- A short name uses lowercase letters, digits, `-` and `_`, starts with a letter
  or digit, and is at most 40 characters. Each machine needs its own; Kanna
  refuses a name another machine already uses.
- The short name is also the machine's **handle**. Type `@beacon/office-mac` in a
  message and the agent uses that machine without looking it up first. Typing
  `@beacon/` in the composer lists your machines with their online state.
- A machine with no short name can still be mentioned: its handle is its hostname
  in lowercase with spaces and punctuation turned into `-`. If two hostnames give
  the same handle, the second gets `-2`.
- **Clear alias** in the same editor goes back to the hostname.

## Grant scope

A freshly paired beacon can do **nothing**. Scope is default-deny, and you
widen it per machine, either in the app (right after pairing, or later with
**Change**) or in Kanna under **Settings → Beacons → Scope**. Both edit the same
grant: Kanna stores it, and a change made in either place reaches a connected
beacon at once.

| Setting | Effect |
| --- | --- |
| Folders the agent may read (`readRoots`) | The only directories the agent can read, list, search or fetch from. Anything outside is denied. Empty means no file access at all. In the app, **Add folder** opens the system folder picker. |
| Folders the agent may write to (`writeRoots`) | The only directories `beacon_push` may put files into. Empty means the agent cannot write to this machine. Set this in Kanna; a beacon cannot widen it. |
| Allow running commands (`exec`) | Off by default. Until it is on, the agent cannot run commands or scripts on this machine. |
| Commands that always run without asking (`execAllowlist`) | With exec on, a command whose name is listed here runs immediately. Any other command asks you first. Set this in Kanna. |
| Run commands and scripts from this chat without asking each time (`autoRunScripts`) | Removes the per-call approval prompt: reads inside your folders and any command you have enabled run immediately. In the app this is the **Ask me in Kanna before each read or command** box, turned off. |

In **Settings → Beacons → Scope**, each setting has an **ⓘ** button beside its
title. Press it to read what the setting does; press it again to hide the text.
The explanations start hidden.

Everything that is allowed but not pre-approved raises an approval prompt in
the chat, so you see what is about to run before it does.

### The auto-run consent

`autoRunScripts` is the one setting that takes the human out of the loop, so
treat turning it on as a one-time, informed consent: you are telling Kanna that
the agent may read inside your folders and run enabled commands and scripts on
**that machine** without asking each time, and that anyone who can sign into
your Kanna can do the same there (which is why a password is required). The
flag is **off by default** and **per machine**, so a beacon paired through the
bare CLI asks before every run until you turn it on. The transcript still
records every run, and turning the setting off withdraws the consent.

## Moving files

Two tools move one whole file between a chat's project and a beacon, without
the file passing through the model:

- **`beacon_pull`** copies a file from the beacon into the project. It must be
  inside the beacon's read folders. By default it lands in
  `.kanna/uploads/<name>` (a taken name becomes `name (1).ext`); the agent can
  name another project-relative destination, and replacing an existing file
  needs `overwrite`.
- **`beacon_push`** copies a project file to a path on the beacon. The path
  must be inside a **write folder** you added under **Settings → Beacons →
  Scope**; without one the push is refused. An existing file is only replaced
  with `overwrite`.

The bytes travel over HTTP in 8 MiB pieces and resume after a dropped
connection. Both ends compute a SHA-256 and the file only appears at its final
name once the checksums match, so a failed or cancelled transfer never leaves a
half-written file. There is no total time limit: a transfer ends only when no
data has moved for two minutes, the beacon disconnects, or you stop the chat.
Both tools ask for approval like any other beacon action unless you turned on
auto-run. The beacon must be updated to the version that speaks protocol 3;
older ones answer that they are too old to transfer files.

## The record, pausing and unpairing (app)

The app's main window shows what Kanna may use and, below it, a **record** of
what Kanna read and ran on this computer: time, target, action and outcome.
The record is kept on this machine (the last 500 entries) and is cleared when
you unpair.

- **Pause** disconnects the beacon without unpairing; Kanna cannot reach the
  machine until you **Resume**. A pause survives a restart.
- **Start when I sign in** (in the **…** menu) launches the app quietly into
  the tray at login. It is on after pairing and off after unpairing.
- **Unpair this computer** (in the **…** menu) tells Kanna to forget the
  machine, deletes the local key and record, and returns the app to its
  pairing screen. If Kanna cannot be reached, the app says so, and you should
  revoke the machine in Kanna as below.

Closing the window keeps the beacon running in the tray; quit it from the tray
menu.

## Updating

A beacon keeps itself on the same version as your Kanna. When it connects to a
Kanna that is newer than itself, it installs that version and restarts into it.
It never moves to an older version, so updating Kanna is what updates your
beacons. `kanna-beacon version` prints the version a command-line beacon runs.

**Update now.** In **Settings → Beacons**, a beacon that is behind shows
**Update available**, and while it is online the row also offers **Update
now**. Next to the version, the row shows what the beacon is doing, for example
**Checking 1.71.0…**, **Downloading 1.71.0…**, **Installing 1.71.0…** and
**Restarting…**. Then the beacon comes back online at the new version. **Up to date** means it already runs
Kanna's version. **Update failed:** names what went wrong, and the beacon stays
online on its old version. Pressing **Update now** again retries at once.

**Where the update comes from.** Kanna only tells the beacon to update; it never
sends a download address, a version or a file. The beacon takes Kanna's version
from the connection and downloads it from the official GitHub release. It
checks the download against that release's `SHA256SUMS` (`SHA256SUMS-win7` for
Windows 7) and deletes it if the checksum does not match. Then it runs the new
copy once to confirm that it reports the right version. Before replacing itself,
it waits for any read or command in progress to finish.

**Right after a release.** Kanna is published a few minutes before the release
finishes uploading the beacon files. In that window a beacon may report that the
release has no file for it yet. It tries again on its own after 30 minutes, and
**Update now** tries again at once.

**Restarting.** `kanna-beacon run` stays in the foreground across updates. The
first process watches the beacon and starts the new version whenever it exits
for an update. Whatever started it (launchd, systemd, a scheduled task or a
terminal) keeps seeing one long-running process. The app and the Windows 7 tray
restart themselves.

**Turning automatic updates off.** Set `KANNA_BEACON_AUTO_UPDATE=disabled` in
the environment of the command-line or Windows 7 beacon. The beacon then no
longer updates on connect, but **Update now** still works. The app reads the
same variable, but an app opened from Finder, the Start menu or at sign-in does
not see variables set in a shell profile. `KANNA_BEACON_RELEASE_BASE` replaces
the download location, for testing against a local copy of a release; leave it
unset. Both are read only on the machine, and Kanna cannot change them.

**Beacons from 1.70 and older need one manual reinstall.** They predate
self-update, so their **Update available** badge links to the download page
instead of offering **Update now**. Install the current version once, as in
[Install](#install). After that, updates happen automatically or with one click.

**The Kanna Beacon app** updates through its built-in updater from the latest
GitHub release. It can update only when the latest release is the same version
as your Kanna. Otherwise it says "the latest release is X, but Kanna is Y" and
downloads nothing; update Kanna to the latest release, then press **Update
now**. On Windows the app must have been installed with `Kanna Beacon-Setup.exe`.
A copy placed anywhere else cannot update itself and asks you to reinstall it
with the installer.

## Revoke

In **Settings → Beacons**, use **Revoke** on a machine. Kanna confirms, then the
row disappears from every open Kanna window, the agent loses access immediately,
Kanna closes that machine's live connection, and the machine must be paired again
to come back. The app shows **Removed from Kanna** and offers **Pair again**. To remove
the CLI daemon from the machine itself, delete the `kanna-beacon` binary and its
stored state (`~/.kanna-beacon`).

## Troubleshooting

- **A push is refused as outside the scope** — add the destination folder under
  **Folders the agent may write to**.
- **A pull fails with "chunk is too large", or never finishes** — some older
  command-line beacons cannot send a file larger than 8 MiB. Update the beacon.
- **"too old to transfer files"** — update the beacon on that machine and
  reconnect it.
- **Pairing is refused** — no Kanna password is set. Set one first.
- **Code expired** — mint a new one; codes are single-use and short-lived.
- **Machine shows Offline** — check that `kanna-beacon run` is running and the
  Kanna URL is reachable from that machine.
- **Update available badge** — press **Update now** on the row. If the badge is
  a link instead, the beacon is 1.70 or older and needs one manual reinstall
  (see [Updating](#updating)). A beacon outside the protocol range Kanna
  supports is refused; one that can update itself installs Kanna's version, and
  an older one exits rather than run.
- **"release v… has no … yet"** — the release is still uploading its beacon
  files. Wait a few minutes, then press **Update now**.
- **"the latest release is X, but Kanna is Y"** (app) — the app updates only to
  the latest release. Update Kanna to the latest release first.
- **The pairing link does nothing** — open Kanna Beacon once so it can register
  the `kanna-beacon:` link handler, or paste the pairing command into its window.
- **Saving the grant says the Kanna is too old** — update Kanna; until then set
  the scope in Kanna Settings.
- **App diagnostics** — the app writes `~/.kanna-beacon/desktop.log`
  (`%USERPROFILE%\.kanna-beacon\desktop.log` on Windows).
