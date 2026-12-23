# the compile service, which worker/index.ts runs as a cloudflare container. run `pnpm build` first
FROM node:26-trixie-slim

# blood compiles through clang, and links wasm with wasm-ld
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates clang curl lld

ARG BLOOD_VERSION=0.0.19
ARG BLOOD_SHA256=1ed9c1a22f26a5de04901a0cd2ac4e5dc86fc74dc1151231d30cc01f88a1b9c8

RUN curl -fsSL -o /tmp/blood.tar.gz "https://github.com/anomalyco/blood/releases/download/v$BLOOD_VERSION/blood-$BLOOD_VERSION-linux-x86_64.tar.gz" \
  && echo "$BLOOD_SHA256  /tmp/blood.tar.gz" | sha256sum --check - \
  && mkdir /opt/blood \
  && tar -xzf /tmp/blood.tar.gz -C /opt/blood \
  && rm /tmp/blood.tar.gz

ENV BLOOD=/opt/blood/blood \
  COMPILER_CONTAINER=true \
  COMPILER_ROOT=/home/node

WORKDIR /app
COPY dist-compiler/ ./

# compiling runs code from strangers, so not as root: blood itself stays read only
USER node
RUN node warm.mjs

EXPOSE 4041
CMD ["node", "server.mjs"]
