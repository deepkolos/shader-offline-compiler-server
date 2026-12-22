# Build with --platform linux/amd64. Vendor Linux binaries are x86_64.
ARG DENO_IMAGE=denoland/deno:debian-2.9.6
ARG VENDOR_BASE_IMAGE=ubuntu:24.04
FROM ${DENO_IMAGE} AS dependencies
USER root
RUN test "$(dpkg --print-architecture)" = amd64 \
    && apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates libstdc++6 libgcc-s1 libgl1 libx11-6 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN mkdir -p /opt/aoc /opt/vendor-tools \
    && chown -R deno:deno /opt/aoc /opt/vendor-tools
ENV HOST=0.0.0.0 PORT=8080 VENDOR_TOOLS_DIR=/opt/vendor-tools
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD deno eval 'const r = await fetch("http://127.0.0.1:" + (Deno.env.get("PORT") ?? "8080") + "/healthz"); Deno.exit(r.ok ? 0 : 1);'
ENTRYPOINT []
CMD ["deno", "task", "start"]

FROM dependencies AS source
COPY deno.json deno.lock ./
COPY src ./src
COPY static ./static
COPY scripts ./scripts
RUN deno check src/http-server.ts && chown -R deno:deno /app
USER deno

# Install Wine before copying sources so source edits reuse the dependency layer.
FROM dependencies AS wine
RUN apt-get update && apt-get install -y --no-install-recommends wine wine64 \
    && rm -rf /var/lib/apt/lists/*
ENV WINEDEBUG=-all WINEARCH=win64 WINEPREFIX=/home/deno/.wine

# AOC is proprietary; mount a user-downloaded directory at /opt/aoc at runtime.
FROM wine AS adreno
COPY --from=source --chown=deno:deno /app /app
ENV AOC_PATH=/opt/aoc/aoc.exe
USER deno

# RGA 2.15's amdllpc requires glibc >= 2.38 and GCC 13's libstdc++.
FROM ${VENDOR_BASE_IMAGE} AS vendors
USER root
RUN test "$(dpkg --print-architecture)" = amd64 \
    && apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates libstdc++6 libgcc-s1 libgl1 libx11-6 wine wine64 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 --user-group deno \
    && mkdir -p /deno-dir /opt/vendor-tools \
    && chown -R deno:deno /deno-dir /opt/vendor-tools
COPY --from=dependencies /usr/bin/deno /usr/bin/deno
COPY --from=source --chown=deno:deno /app /app
WORKDIR /app
ENV HOST=0.0.0.0 PORT=8080 DENO_DIR=/deno-dir VENDOR_TOOLS_DIR=/opt/vendor-tools \
    WINEDEBUG=-all WINEARCH=win64 WINEPREFIX=/home/deno/.wine
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD deno eval 'const r = await fetch("http://127.0.0.1:" + (Deno.env.get("PORT") ?? "8080") + "/healthz"); Deno.exit(r.ok ? 0 : 1);'
USER deno
ENTRYPOINT []
CMD ["deno", "task", "start"]

FROM source AS runtime
