---
title: Deploy with Docker
description: Container deployment.
---

## Dockerfile (minimal)

```dockerfile
FROM oven/bun:1
RUN bun install -g @cuongtran001/kanna

# The data directory is always $HOME/.kanna, so mount the volume where HOME points.
ENV HOME=/data
WORKDIR /data
VOLUME ["/data"]

EXPOSE 3210
ENTRYPOINT ["kanna"]
CMD ["--remote", "--no-open"]
```

:::caution[`KANNA_HOME` does not exist]
Setting `ENV KANNA_HOME=/data` does nothing: the container writes its chats to
the image's own `$HOME` and loses them when it is replaced. Set `HOME` instead,
as above; see [Self-host basics](/guides/ops/self-host/#persistence).
:::

Use a glibc image such as the Debian-based `oven/bun:1`. Kanna has no executable for
musl, so `oven/bun:alpine` does not work.

## Build + run

```bash
docker build -t kanna .
docker run -d \
  --name kanna \
  -p 3210:3210 \
  -v kanna-data:/data \
  kanna --remote --no-open --password changeme
```

The password is a **CLI flag**, not an `-e` variable. Anything after the image
name replaces `CMD`, so repeat `--remote --no-open`.

Kanna checks npm when it starts and installs a newer version inside the
container. Add `-e KANNA_DISABLE_SELF_UPDATE=1` to stay on the version in the
image; see [Self-update](/guides/ops/self-update/#update-on-start).

## Check the volume is actually being used

Worth doing once, because the failure mode is silent — the app works fine until
the container is replaced:

```bash
docker exec kanna ls /data/.kanna/data
```

You should see `.jsonl` event logs and, once you have chatted, `transcripts/`. An empty or missing
path means `HOME` is not pointing at the mount.

## The agent runs inside the container

Kanna spawns the `claude` / `codex` / `agy` CLIs as subprocesses, and they inherit the
container's filesystem and `HOME`. `claude` ships with Kanna; `codex` and `agy`
have to be added to the image if you use them. Mount in the repositories you want
to work on: the agent can only see what the container can see.
