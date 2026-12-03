---
title: ChatGPT advisor
description: Let Kanna's agents ask GPT for a second opinion through the chatgpt_ask tool, paid by your own ChatGPT plan through Sign in with ChatGPT — setup, tools, limits and security.
---

Kanna can give its agents a second model to consult. After you sign in with your
ChatGPT account, every Kanna agent (Claude, Codex and Antigravity chats) gets two
extra tools:

- **`chatgpt_ask`** sends one prompt to GPT and returns its answer as text, with the
  model used and token usage when OpenAI reports it.
- **`chatgpt_list_models`** lists the models your ChatGPT account may use.

Agents use them for reviews, research and second opinions. GPT only answers: it
gets no tools, it cannot run anything, and Kanna never executes what it says.

Requests go to OpenAI's public Responses API and are paid by your **ChatGPT plan**
through OpenAI's official *Sign in with ChatGPT* plan usage. No OpenAI API key is
used, and Kanna never falls back to one.

This is the opposite direction from the [Remote MCP server](/guides/user/remote-mcp/),
which lets ChatGPT drive Kanna.

## Requirements

- A ChatGPT **Plus or Pro** account with plan usage for apps allowed. Plus shares one
  five-hour limit across every app that uses the plan.
- A browser on the machine where you run `kanna chatgpt login`.
- Your own Kanna instance. OpenAI allows plan usage for open-source and locally run
  apps; do **not** turn this on for a paid or multi-user hosted Kanna unless OpenAI
  has approved that deployment.

## Sign in

```bash
kanna chatgpt login
```

Kanna opens your browser at OpenAI's sign-in page and waits for the redirect on
`http://127.0.0.1:1457/auth/callback` (pick another port with `--port`). Approve
the ChatGPT plan usage request. The terminal then reports the connected account.

**Browser on another machine.** If you reach the machine through SSH or a tunnel, the
browser's redirect lands on its own `127.0.0.1` and fails to load. Approve the request
there anyway, copy the full address of that failed page
(`http://127.0.0.1:1457/auth/callback?...`), paste it into the terminal where
`kanna chatgpt login` is waiting and press Enter. Kanna finishes the sign-in from the
pasted address exactly as if the browser had reached it. Paste it within a few minutes:
the code is single use, and an address from an older attempt is ignored with a warning.

The tools appear in agent sessions that start after you sign in. They stay hidden while you are
signed out, and also when you signed in but declined plan usage: run
`kanna chatgpt login` again and approve it.

| Command | What it does |
| --- | --- |
| `kanna chatgpt login` | Sign in again with the selected account |
| `kanna chatgpt login --new` | Add another ChatGPT account and select it |
| `kanna chatgpt status` | Show the accounts, which one is selected, and whether plan usage is on |
| `kanna chatgpt select <profileId>` | Make another signed-in account the one agents use |
| `kanna chatgpt logout` | Revoke the selected account's session and forget its tokens |

## Run Kanna on your own server

The sign-in redirect goes to `127.0.0.1` on the computer running the browser, so a
remote server cannot catch it. Follow OpenAI's documented transfer instead:

1. On the server, run `kanna chatgpt status` once. It creates the server's own host ID.
2. On your laptop, run `kanna chatgpt login` with the same ChatGPT account.
3. Copy `~/.kanna/chatgpt-auth.json` to the server's `~/.kanna/` over SSH
   (`scp`), keeping its `0600` permissions. Do not copy `chatgpt-host.json`.
4. The server refreshes the tokens from then on.

OpenAI does not yet support per-host usage attribution or revoking only a
transferred session.

## Limits and errors

`chatgpt_ask` is stateless: GPT sees only the prompt of that call, never your ChatGPT
conversations, memory or GPTs. The prompt is limited to 100,000 characters and a call
gives up after five minutes.

A failed call returns a `status` the agent can read:

| status | Meaning |
| --- | --- |
| `not_connected` | No signed-in account, or it was signed out |
| `plan_usage_disabled` | You signed in but did not allow plan usage |
| `reauth_required` | The session expired or was revoked; sign in again |
| `not_eligible` | OpenAI does not allow plan usage for this account or workspace |
| `usage_limit` | Your plan's limit for apps is used up; check ChatGPT Settings → Usage |
| `unavailable` | OpenAI could not serve or check usage right now; try later |
| `unsupported` | The request used something plan usage does not support |
| `failed`, `incomplete`, `disconnected` | GPT did not finish an answer |
| `timed_out`, `cancelled` | The call ran too long or the turn was stopped |
| `http_error`, `error` | Another OpenAI or network error; the result carries the HTTP status, code and request id when there is one |

Kanna never retries a call on its own, because each attempt counts against your
plan. A call that did not finish never returns half an answer as if it were complete.

## Security

- Tokens live in `~/.kanna/chatgpt-auth.json` with `0600` permissions and never
  appear in tool results, logs or URLs.
- Whatever an agent puts in the prompt leaves your machine for OpenAI. The tool asks
  agents not to send secrets, and every call is visible in the transcript. To block
  it in Claude chats, add a Claude Code permission rule denying
  `mcp__kanna__chatgpt_ask`.
- If you think the tokens leaked, disconnect Kanna in ChatGPT Settings and run
  `kanna chatgpt logout`.
