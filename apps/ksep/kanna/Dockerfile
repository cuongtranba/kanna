FROM oven/bun:1.5.0-debian
RUN apt-get update && apt-get install -y --no-install-recommends git gh jq curl ripgrep ca-certificates tzdata procps python3 socat && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 1500 -s /bin/bash ksep
USER ksep
ENV BUN_INSTALL=/home/ksep/.bun BUN_INSTALL_BIN=/home/ksep/.bun/bin BUN_INSTALL_GLOBAL_DIR=/home/ksep/.bun/install/global PATH=/home/ksep/.ksep/bin:/home/ksep/.bun/bin:/usr/local/bin:/usr/bin:/bin
RUN bun add -g @cuongtran001/kanna@1.119.0 @cuongtran001/c3x-cli@11.14.5 && ln -sf "$(command -v bun)" /home/ksep/.bun/bin/node
RUN mkdir -p /home/ksep/.ksep/bin /home/ksep/.kanna /home/ksep/work
COPY --chown=ksep:ksep ksep-gh-token /home/ksep/.ksep/bin/ksep-gh-token
COPY --chown=ksep:ksep gitconfig /home/ksep/.gitconfig
COPY --chown=ksep:ksep c3x-cache /home/ksep/.cache/c3x/11.14.5
COPY --chown=ksep:ksep c3x /home/ksep/.ksep/bin/c3x
COPY --chown=ksep:ksep ksep-gh /home/ksep/.ksep/bin/ksep-gh
COPY --chown=ksep:ksep entry.sh /home/ksep/.ksep/bin/ksep-entry
WORKDIR /home/ksep/work
EXPOSE 3210
CMD ["ksep-entry"]
