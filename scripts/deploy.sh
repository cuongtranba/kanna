#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GLOBAL_LINK="$HOME/.bun/install/global/node_modules/@cuongtranba/kanna"
PM2_NAME="${KANNA_PM2_PROCESS_NAME:-kanna}"
PM2_TEMPLATE="$REPO_DIR/scripts/pm2.config.cjs.tmpl"
PM2_CONFIG="$REPO_DIR/scripts/pm2.config.cjs"
PM2_ENV_FILE="$REPO_DIR/scripts/pm2.env"
PM2_SECRETS_DIR="$REPO_DIR/scripts/pm2.secrets"

cd "$REPO_DIR"

# Load local secrets (cloudflared token, password) from untracked file if present.
if [[ -f "$PM2_ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a; source "$PM2_ENV_FILE"; set +a
fi

write_secret() {
  (umask 077 && mkdir -p "$PM2_SECRETS_DIR" && printf '%s\n' "$2" > "$PM2_SECRETS_DIR/$1")
}

# Compose args passed to ./bin/kanna. Secrets go through files that only this user
# can read, so they never show up in the process list or the rendered pm2 config.
# Paths are relative to the pm2 cwd because pm2 splits args on spaces.
KANNA_ARGS="--no-open"
if [[ -n "${KANNA_CLOUDFLARED_TOKEN:-}" ]]; then
  write_secret cloudflared-token "$KANNA_CLOUDFLARED_TOKEN"
  KANNA_ARGS="$KANNA_ARGS --cloudflared-token-file scripts/pm2.secrets/cloudflared-token"
fi
if [[ -n "${KANNA_PASSWORD:-}" ]]; then
  write_secret password "$KANNA_PASSWORD"
  KANNA_ARGS="$KANNA_ARGS --password-file scripts/pm2.secrets/password"
fi
export KANNA_ARGS
unset KANNA_CLOUDFLARED_TOKEN KANNA_PASSWORD

if [[ ! -L "$GLOBAL_LINK" ]]; then
  echo "→ Linking $GLOBAL_LINK → $REPO_DIR"
  rm -rf "$GLOBAL_LINK"
  mkdir -p "$(dirname "$GLOBAL_LINK")"
  ln -s "$REPO_DIR" "$GLOBAL_LINK"
fi

if [[ ! -d node_modules ]] || [[ package.json -nt node_modules ]] || [[ bun.lock -nt node_modules ]]; then
  echo "→ bun install"
  bun install
fi

echo "→ bun run build"
bun run build

if ! command -v pm2 >/dev/null 2>&1; then
  echo "→ bun install -g pm2"
  bun install -g pm2
fi

if ! command -v envsubst >/dev/null 2>&1; then
  echo "✗ envsubst not found (install gettext: brew install gettext)" >&2
  exit 1
fi

echo "→ render $PM2_CONFIG"
REPO_DIR="$REPO_DIR" PM2_NAME="$PM2_NAME" KANNA_ARGS="$KANNA_ARGS" \
  envsubst '${REPO_DIR} ${PM2_NAME} ${KANNA_ARGS}' < "$PM2_TEMPLATE" > "$PM2_CONFIG"

if pm2 describe "$PM2_NAME" >/dev/null 2>&1; then
  echo "→ pm2 reload $PM2_NAME"
  pm2 reload "$PM2_CONFIG" --update-env
else
  echo "→ pm2 start $PM2_NAME"
  pm2 start "$PM2_CONFIG"
fi

pm2 save
echo "✓ kanna running under pm2"
