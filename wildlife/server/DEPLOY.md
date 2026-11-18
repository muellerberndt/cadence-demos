# Deploying a Wild world server

The world server runs Wild worlds that keep living while nobody watches, several at once, and
serves their frames to the Wild page, which plays them with a timeline and Live. It is one Docker
image. The brains in it are built from Cadence commit 1ce1c120 (github.com/muellerberndt/cadence),
pinned by its full hash in the `Dockerfile`.

## The image

From a checkout of this repository:

```
docker build -f wildlife/server/Dockerfile -t wild-server wildlife
```

The build compiles the Rust crate (a few minutes) and installs the Cadence library; the image is
about 300 MB. Run it with a volume for the worlds:

```
docker run -d --name wild --restart unless-stopped -p 8851:8851 -v wild-data:/data wild-server
docker logs wild
```

The log prints the server's address and its token. The token is made at the first start and kept in
the volume (`/data/token`); set `WILD_TOKEN` to choose one. In the page: **Server**, then the
address and the token, then **Connect**.

Settings (environment variables, `-e NAME=value`):

| Variable | Default | What |
| --- | --- | --- |
| `WILD_WORLDS` | 4 | Worlds that run at once; more wait for a free slot |
| `WILD_THREADS` | 0 | Threads a world (0: the machine's cores shared among the worlds) |
| `WILD_TOKEN` | made at the first start | The token every request carries |
| `WILD_ORIGINS` | `*` | The pages allowed to call the server (CORS), comma-separated, for example `https://cadence.floatingpragma.ai` |
| `WILD_URL` | `http://localhost:8851` | The address the log prints (behind a proxy, the public one) |
| `WILD_PORT` | 8851 | The port inside the container |

Worlds live in the volume: `/data/worlds/<world>/` holds a world's frames (its newest two world
hours) and its newest three checkpoints (one every three world minutes, a wall minute apart at
least). When the container starts again, every world that was running goes on from its newest
checkpoint; what it lived after that checkpoint is lived again. On `docker stop` each world writes a
checkpoint first; give it time with `docker stop -t 30 wild`.

## Where to run it

### A home machine

Any machine with Docker and a few cores. Run the image as above. The page at
`http://localhost:8000` (served from `wildlife/web`) connects to `http://localhost:8851`. A page served
over HTTPS (the hosted demo) can call `http://localhost` in most browsers, since a browser treats
localhost as a secure origin; another machine in your network needs HTTPS (below).

### A VPS

Any Linux server with Docker, from Hetzner, OVH, DigitalOcean or a similar provider. A server with
dedicated cores runs worlds at a steadier speed than one with shared cores. Install Docker
(`curl -fsSL https://get.docker.com | sh`), build or copy the image, run it, and put HTTPS in front
of it (below). Open only ports 80 and 443 to the world; keep 8851 local to the machine.

### AWS EC2

A spot instance is the cheapest way to run a large server for hours. In one region:

1. **Security group**: inbound TCP 443 (and 80, for the certificate) from anywhere, and TCP 22 from
   your own address only. No inbound 8851.
2. **Launch template**: Amazon Linux 2023 or Ubuntu, a compute type (for example c7a.8xlarge, 32
   vCPUs, or c7a.24xlarge, 96), a 30 GB disk, the security group, and in *Advanced details*:
   *Purchasing option* spot, *Shutdown behavior* stop (or terminate), and this user data:

   ```
   #!/bin/bash
   set -e
   dnf install -y docker git || (apt-get update && apt-get install -y docker.io git)
   systemctl enable --now docker
   git clone --depth 1 https://github.com/muellerberndt/cadence-demos.git /opt/demos
   docker build -f /opt/demos/wildlife/server/Dockerfile -t wild-server /opt/demos/wildlife
   docker run -d --name wild --restart unless-stopped -p 127.0.0.1:8851:8851 \
     -e WILD_WORLDS=8 -v wild-data:/data wild-server
   ```

   Add the HTTPS step below to the user data, or do it once by hand.
3. **Launch** from the template. `docker logs wild` (over SSH) prints the token.
4. **Saving cost**: *Stop* the instance when no world needs to run; the disk keeps the worlds, and
   they go on from their checkpoints at the next start. *Terminate* it to stop paying for the disk
   too (the worlds are gone; export the ones you want first). A spot instance can be taken back by
   AWS at any time; with *Shutdown behavior* stop and a persistent spot request it starts again
   when capacity returns, and its worlds go on from their checkpoints.

## HTTPS

A page served over HTTPS (the hosted demo) can only call a server over HTTPS. Two ways:

**Caddy** (a domain name pointing at the server, ports 80 and 443 open):

```
docker run -d --name caddy --restart unless-stopped --network host \
  -v caddy-data:/data caddy caddy reverse-proxy --from wild.example.org --to 127.0.0.1:8851
```

Caddy gets and renews the certificate itself. Then connect the page to `https://wild.example.org`
and start the world server with `-e WILD_URL=https://wild.example.org`.

**A tunnel** (no open port, no domain of your own): for example
`cloudflared tunnel --url http://localhost:8851` prints an `https://...trycloudflare.com` address
to connect to. A tunnel suits a home machine behind a router.

## Sizing

A world's speed depends on its size and on the cores it gets. Measured speeds (`wildlife/evidence/speeds.json`):

| Scenario | Machine | Threads | Speed |
| --- | --- | --- | --- |
| Feast and fear (40 founders) | AWS c7a.24xlarge, 4 worlds on it | 24 | 24.8x |
| Feast and fear (300 founders) | AWS c7a.24xlarge, one world | 96 | 26.6x |
| Feast and fear (300 founders) | AWS c7i.24xlarge, one world | 96 | 23.3x |
| Evolution v2 (240 founders) | Apple M-series laptop, one world | 4 | 0.6x |

Guidance: a small scenario runs faster than its own clock on 4 to 8 cores; Evolution v2 and the
large worlds want 16 cores or more a world for real time, and many more for Max. Set `WILD_WORLDS`
to the worlds you want at once; the cores are shared among them.

## Costs

On AWS the price is the instance's hourly price while it runs, plus its disk. A c7a.24xlarge spot
instance in us-east-1 cost about $1.02 an hour on 2026-11-17 (four worlds at once: about $0.26 an
hour a world). Spot prices change; the EC2 console shows the current ones. A VPS has a fixed
monthly price; see the provider's price list. A home machine costs its electricity.

## Updating

```
cd cadence-demos && git pull
docker build -f wildlife/server/Dockerfile -t wild-server wildlife
docker stop wild && docker rm wild
docker run -d --name wild --restart unless-stopped -p 8851:8851 -v wild-data:/data wild-server
```

The volume keeps the worlds and the token; each running world goes on from its newest checkpoint.

## Troubleshooting

- **The page says "Not reached"**: the address is wrong, the server is not running (`docker ps`,
  `docker logs wild`), or a firewall closes the port.
- **"the token is missing or wrong"**: copy the token from `docker logs wild` (or `/data/token`).
- **The page is on HTTPS and the server on HTTP**: the browser blocks the call; put HTTPS in front
  (Caddy or a tunnel) or serve the page yourself over HTTP.
- **A CORS error in the browser's console**: set `WILD_ORIGINS` to the page's origin, or `*`.
- **A world runs slower than asked**: the machine has too few cores for the worlds on it; run fewer
  worlds (`WILD_WORLDS`) or give each more threads (`WILD_THREADS`).
- **A world stopped by itself**: its animals died out (a world ends when none is left) or its run
  failed; `/data/worlds/<world>/run.log` says which.

## Hosting the replays

The page's **Watch a replay** reads its replays from a base address: `?replays=` in the page's
address, else `<meta name="wild-replays" content="...">` in `web/index.html`, else `replays/` beside
the page. At that address lie `catalogue.json` and one folder a replay (`manifest.json`,
`poster.jpg`, `frames/`), as `tools/make_cut.py` writes them. Replays are a few megabytes each and
stay out of git.

**S3 with CloudFront.** Make a bucket (public access blocked), copy the replays into it, and put a
CloudFront distribution in front of it with an origin access control:

```
aws s3 sync replays/ s3://my-wild-replays/replays/ --cache-control "public, max-age=3600"
```

Give the bucket a CORS rule that allows `GET` from the page's origin, and the distribution a response
headers policy that passes it on (the managed *CORS-With-Preflight* policy does). Then set the page's
base to `https://<distribution>.cloudfront.net/replays/`. A replay's files never change once made;
a new cut gets a new folder name, and `catalogue.json` is the one file to refresh (a CloudFront
invalidation of `/replays/catalogue.json`, or a short max-age on it).

**GitHub.** A release's assets are downloaded through a redirect that sends no CORS headers, so a
page on another origin cannot read them; GitHub Pages can. Put the replays in a repository (or a
`gh-pages` branch) with Pages turned on, and set the base to
`https://<user>.github.io/<repository>/replays/`. Pages serves files up to 100 MB and sends
`Access-Control-Allow-Origin: *`.
