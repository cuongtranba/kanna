---
title: KSEP Runbook
description: Rebuild, run and maintain the isolated containers that KSEP's cron jobs run in.
---

The rules KSEP follows are on [KSEP Self-Evolution Protocol](/reference/ksep/). This page is
how to stand up and keep the environment those rules assume. Everything needed to rebuild
it is in `apps/ksep/`, except the secrets, which live only in the owner's Keychain and
the container volumes.

## What is where

| Path | What it is |
| --- | --- |
| `apps/ksep/run.sh` | Creates the network and volumes, builds the three images, and starts the containers |
| `apps/ksep/kanna/` | Image for `ksep-kanna`: Kanna, `c3x`, `ksep-gh`, `ksep-gh-token`, the bot's git identity |
| `apps/ksep/kanna/fetch-c3x.sh` | Downloads and checksum-verifies the Linux `c3x` runtime into `kanna/c3x-cache/` (not committed) |
| `apps/ksep/egress/allow.txt` | The only hosts `ksep-kanna` can reach, one regular expression per line |
| `apps/ksep/egress/reddit-mcp.conf` | Forwards `/mcp` and `/token` of the owner's `mcp-reddit` server to `ksep-kanna`, and refuses every other path |
| `apps/ksep/tokens/server.ts` | Mints one-hour installation tokens from the GitHub app keys |
| `apps/ksep/seed/deny-rules.json` | The deny rules copied to `.claude/settings.local.json` in the clone |
| `apps/ksep/seed/seed.sh`, `seed.jq` | Put the Claude OAuth token and Claude models into the container's Kanna settings |
| `apps/ksep/seed/seed-reddit.sh` | Puts the read-only `mcp-reddit` server entry into the container's Kanna settings |
| `apps/ksep/seed/checks.sh` | The isolation checks, run inside `ksep-kanna` |
| `apps/ksep/seed/revoke.sh` | Revokes any GitHub installation token found in a file |
| `apps/ksep/host/manifest-server.ts` | Creates the two GitHub apps through GitHub's manifest flow |
| `apps/ksep/host/ksep-gh-token` | Mints a bot token on the Mac, from the Keychain key |
| `apps/ksep/host/reddit-grant.ts` | Asks the owner's `mcp-reddit` server for a read-only grant and prints the Kanna server entry |

Not in git:

| Item | Where |
| --- | --- |
| GitHub app ids and installation ids | `~/.ksep/apps/research.json`, `implement.json` |
| GitHub app private keys | Keychain items `ksep-github-app-research` and `ksep-github-app-implement`, and the `ksep-secrets` volume |
| Claude OAuth token, read-only `mcp-reddit` grant, cron jobs, chat history | `ksep-kanna-home` volume |
| Repository clone, worktrees, live deny rules | `ksep-work` volume |

## Rebuild from nothing

Run these on the Mac with OrbStack running, from a checkout of `main`.

1. Create the GitHub apps if they do not exist. Run `bun run apps/ksep/host/manifest-server.ts`,
   then open `http://127.0.0.1:47811/start?role=research` and `…?role=implement` while
   signed in to GitHub. Install each app on `cuongtranba/kanna` only (Settings,
   Applications, Configure, Only select repositories). Stop the server afterwards. Set
   the repository variable `KSEP_BOT_LOGINS` to
   `kanna-ksep-research[bot],kanna-ksep-implement[bot]`.
2. Write `~/.ksep/apps/<role>.json` installation ids if they are missing:
   `apps/ksep/host/ksep-gh-token <role>` fills it in on first use.
3. Start everything: `sh apps/ksep/run.sh`.
4. Load the app keys into the `ksep-secrets` volume:

   ```sh
   jq -s '{research: (.[] | select(.role=="research") | {id, installation_id}), implement: (.[] | select(.role=="implement") | {id, installation_id})}' ~/.ksep/apps/research.json ~/.ksep/apps/implement.json \
     | docker run --rm -i -v ksep-secrets:/secrets alpine:3.22 sh -c 'umask 077; cat > /secrets/apps.json; chown 1000:1000 /secrets/apps.json'
   for role in research implement; do
     security find-generic-password -s ksep-github-app-$role -a private-key -w | base64 -d \
       | docker run --rm -i -v ksep-secrets:/secrets alpine:3.22 sh -c "umask 077; cat > /secrets/$role.pem; chown 1000:1000 /secrets/$role.pem"
   done
   docker restart ksep-tokens
   ```

5. Load the Claude OAuth token labelled `me` and the owner's Claude models into the
   container's Kanna (stop it first so it does not overwrite the file):

   ```sh
   docker stop ksep-kanna
   jq '[.customModels[] | select(.provider=="claude")]' ~/.kanna/data/settings.json > apps/ksep/seed/models.json
   jq -c '[.claudeAuth.tokens[] | select(.label == "me")][0] | {id, label, token, addedAt, status: "active"}' ~/.kanna/data/settings.json \
     | docker run --rm -i -v ksep-kanna-home:/home/ksep/.kanna -v "$PWD/apps/ksep/seed":/seed:ro --entrypoint sh ksep-kanna:1.119.0 /seed/seed.sh
   rm apps/ksep/seed/models.json
   docker start ksep-kanna
   ```

6. Give the research run read-only Reddit. It needs the owner's `mcp-reddit` server
   (mcp-anything) running on the Mac at `127.0.0.1:7341` and logged in to Reddit. Run
   this, open the link it prints, and press Allow; the page must list only `read`:

   ```sh
   docker stop ksep-kanna
   bun run apps/ksep/host/reddit-grant.ts \
     | docker run --rm -i -v ksep-kanna-home:/home/ksep/.kanna -v "$PWD/apps/ksep/seed":/seed:ro --entrypoint sh ksep-kanna:1.119.0 /seed/seed-reddit.sh
   docker start ksep-kanna
   ```

   The script refuses any grant that is not exactly `read`. Without this step the
   research run reports Reddit as unreachable and nothing else changes.
7. Clone the repository inside the container and install the deny rules:

   ```sh
   docker exec ksep-kanna sh -c 'cd ~/work && git clone -q https://github.com/cuongtranba/kanna kanna && cd kanna && bun install --frozen-lockfile && echo .claude/settings.local.json >> .git/info/exclude'
   docker cp apps/ksep/seed/deny-rules.json ksep-kanna:/home/ksep/work/kanna/.claude/settings.local.json
   docker exec -u 0 ksep-kanna chown ksep:ksep /home/ksep/work/kanna/.claude/settings.local.json
   ```

8. Check isolation: `docker cp apps/ksep/seed/checks.sh ksep-kanna:/tmp/checks.sh && docker exec ksep-kanna bash /tmp/checks.sh`.
   Every outside host but GitHub, Anthropic and the allowlist must fail, the `mcp-reddit`
   consent and registration pages must answer 403, and there must be
   no `~/.ssh`, no `gh` login and no token-like environment variable.
9. Open `http://127.0.0.1:3399`, add the project `/home/ksep/work/kanna` (Existing Path),
   and in a chat on `claude-opus-5-5`, effort High, arm the two jobs from the `ksep`
   skill's `references/cron.md`.

## Everyday operations

| Task | Command |
| --- | --- |
| Open the UI | `http://127.0.0.1:3399` |
| See what a run did | the run's chat in the UI, or `docker exec ksep-kanna ls ~/.kanna/data/transcripts` |
| Container logs | `docker logs --since 1h ksep-kanna` (also `ksep-egress`, `ksep-tokens`) |
| Refresh the clone | `docker exec ksep-kanna sh -c 'cd ~/work/kanna && git fetch -q origin && git merge --ff-only -q origin/main && bun install --frozen-lockfile'` |
| Change the deny rules | edit `apps/ksep/seed/deny-rules.json` through a pull request, then `docker cp` it as in step 7 |
| Allow a new outside host | add it to `apps/ksep/egress/allow.txt` through a pull request, then rebuild and restart `ksep-egress` |
| Upgrade Kanna in the container | change the version in `apps/ksep/kanna/Dockerfile` through a pull request, then `KSEP_KANNA_TAG=<version> sh apps/ksep/run.sh` (volumes keep jobs and history) |
| Replace the Claude token | step 5 with another label |
| Renew Reddit access | step 6, then revoke the old client |
| Take Reddit access away | `~/.mcp-anything/bin/mcp-reddit clients`, then `~/.mcp-anything/bin/mcp-reddit clients revoke <client-id>` for `KSEP research (read-only)` |
| A bot token leaked into a transcript | `docker cp apps/ksep/seed/revoke.sh ksep-kanna:/tmp/revoke.sh && docker exec ksep-kanna sh /tmp/revoke.sh <transcript>`, then `docker restart ksep-tokens` |
| Rotate an app key | generate a new key on the app's GitHub settings page, store it in the Keychain item, repeat step 4, delete the old key on GitHub |

## Stop

In order of reach: pause or remove a job on the UI's Cron jobs page; `docker stop ksep-kanna`;
`docker rm -f ksep-kanna ksep-egress ksep-tokens`; uninstall the two apps on GitHub.
Removing the volumes (`docker volume rm ksep-kanna-home ksep-work ksep-secrets`) deletes the
token, the jobs, the history and the keys held by the containers.
