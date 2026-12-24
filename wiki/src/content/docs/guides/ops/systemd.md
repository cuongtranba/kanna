---
title: Deploy with systemd
description: systemd unit for long-running Kanna.
---

## Unit file

`/etc/systemd/system/kanna.service`:

```ini
[Unit]
Description=Kanna
After=network.target

[Service]
Type=simple
User=kanna

# The data directory is always $HOME/.kanna, so point HOME at where you want
# state to live.
Environment=HOME=/var/lib/kanna

# Port and password are CLI flags, not env vars.
# The file holds only the password; make it readable by the kanna user alone.
ExecStart=/usr/local/bin/kanna --port 3210 --password-file /etc/kanna/password --no-open
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
```

`kanna` must be on the unit's `PATH`, because the supervisor starts its child as
`kanna`, and so must the package manager you installed it with, for
[updates](/guides/ops/self-update/). If they live in `~/.bun/bin`, add that directory
with an `Environment=PATH=…` line.

## Enable + start

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now kanna
sudo systemctl status kanna
```

## Logs

```bash
journalctl -u kanna -f
```

## Self-update under systemd

Nothing to configure. The process systemd watches is Kanna's
[supervisor](/guides/ops/self-update/#supervisor-mode-default), which restarts the
server itself after an update and never exits. `Restart=on-failure` above is there
for genuine crashes.

