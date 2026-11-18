# The Wildlife compute server: worlds that keep running while nobody watches, played in the Wildlife page.
# Build it from the demo's folder (wildlife/):  docker build -f server/Dockerfile -t wildlife-server .
# The brains are Cadence's, built from Cadence commit 1ce1c120 (github.com/muellerberndt/cadence),
# pinned by its hash.

FROM rust:1-bookworm AS crate
ARG CADENCE_COMMIT=1ce1c1202188394ab9f84666faf6227edd937b01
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
RUN pip install --no-cache-dir "numpy>=1.26" "numba>=0.60" "scipy>=1.10"
COPY --from=crate /cadence /tmp/cadence
RUN pip install --no-cache-dir --no-deps /tmp/cadence && rm -rf /tmp/cadence
COPY --from=crate /libwild_core.so /opt/wild/libwild_core.so
COPY wild /opt/wild/wild
COPY configs /opt/wild/configs
COPY instincts /opt/wild/instincts
COPY server/worldserver.py /opt/wild/server/worldserver.py
ENV WILD_CORE=/opt/wild/libwild_core.so WILD_DATA=/data WILD_PORT=8851 PYTHONUNBUFFERED=1 \
    OMP_NUM_THREADS=1 NUMBA_NUM_THREADS=1 NUMBA_CACHE_DIR=/data/.numba
WORKDIR /opt/wild
VOLUME /data
EXPOSE 8851
STOPSIGNAL SIGTERM
CMD ["python", "server/worldserver.py"]
