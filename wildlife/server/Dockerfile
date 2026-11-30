# The Wildlife compute server: worlds that keep running while nobody watches, played in the Wildlife page.
# Build it from the demo's folder (wildlife/):  docker build -f server/Dockerfile -t wildlife-server .
# A prebuilt image for amd64 and arm64: ghcr.io/muellerberndt/wildlife-server (DEPLOY.md).
# The brains are Cadence's, built from Cadence commit c38c001e (cadence-net 0.104.3 with the native core) (github.com/muellerberndt/cadence),
# pinned by its hash.

FROM rust:1-bookworm AS crate
ARG CADENCE_COMMIT=c38c001e45e3a37b26cc8be8d34a298c0c09c140
# optional: RUSTFLAGS for the machine the image runs on, for example "-C target-cpu=native"
ARG RUSTFLAGS=""
RUN git init -q /cadence \
 && git -C /cadence fetch -q --depth 1 https://github.com/muellerberndt/cadence.git "$CADENCE_COMMIT" \
 && git -C /cadence checkout -q FETCH_HEAD \
 && test "$(git -C /cadence rev-parse HEAD)" = "$CADENCE_COMMIT"
COPY core /src/core
RUN rm -rf /src/core/cadence && ln -s /cadence /src/core/cadence \
 && cd /src/core && RUSTFLAGS="$RUSTFLAGS" cargo build --release \
 && cp target/release/libwild_core.so /libwild_core.so

FROM python:3.12-slim-bookworm
ARG CADENCE_COMMIT=c38c001e45e3a37b26cc8be8d34a298c0c09c140
ARG WILD_REVISION=""
LABEL org.opencontainers.image.title="wildlife-server" \
      org.opencontainers.image.description="The Wildlife compute server: Wild worlds with Cadence brains, streamed to the Wildlife page" \
      org.opencontainers.image.source="https://github.com/muellerberndt/cadence-demos" \
      org.opencontainers.image.licenses="GPL-3.0-only"
# tini: PID 1 passes docker stop's SIGTERM on to the server and reaps every ended process
RUN apt-get update && apt-get install -y --no-install-recommends tini procps && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir "numpy>=1.26" "numba>=0.60" "scipy>=1.10"
COPY --from=crate /cadence /tmp/cadence
RUN pip install --no-cache-dir --no-deps /tmp/cadence && rm -rf /tmp/cadence
COPY --from=crate /libwild_core.so /opt/wild/libwild_core.so
COPY wild /opt/wild/wild
COPY configs /opt/wild/configs
COPY instincts /opt/wild/instincts
COPY server/worldserver.py /opt/wild/server/worldserver.py
ENV WILD_CORE=/opt/wild/libwild_core.so WILD_DATA=/data WILD_PORT=8851 PYTHONUNBUFFERED=1 \
    OMP_NUM_THREADS=1 NUMBA_NUM_THREADS=1 NUMBA_CACHE_DIR=/data/.numba \
    CADENCE_COMMIT=$CADENCE_COMMIT WILD_REVISION=$WILD_REVISION
WORKDIR /opt/wild
VOLUME /data
EXPOSE 8851
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD python -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:%s/health' % os.environ.get('WILD_PORT','8851'),timeout=4)"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["python", "server/worldserver.py"]
