# Deploying a Wildlife compute server

The Wildlife compute server runs worlds that keep living while nobody watches, several at once and
larger than a browser tab holds, and serves their frames to the Wildlife page, which plays them with
a timeline and Live. It is one Docker container. It runs on any machine with Docker (AWS or any
other cloud, a server you rent, a computer at home) and uses all the cores it finds: the worlds
that run at once share them. The brains in it are built from Cadence commit 1ce1c120
(github.com/muellerberndt/cadence), pinned by its full hash in the `Dockerfile`.

## Quick start (any machine with Docker)

1. Build the image from a checkout of this repository (the Rust crate compiles in a few minutes;
   the image is about 300 MB):

   ```
   git clone --depth 1 https://github.com/muellerberndt/cadence-demos.git
   docker build -f cadence-demos/wildlife/server/Dockerfile -t wildlife-server cadence-demos/wildlife
   ```

2. Run it, with a volume that keeps the worlds and the access key:

   ```
   docker run -d --name wildlife --restart unless-stopped -p 8851:8851 -v wildlife-data:/data wildlife-server
   docker logs wildlife
   ```

   The log prints the server's address and its **access key**, for example:

   ```
   Wildlife compute server: http://localhost:8851
   access key: 3f9c...
   4 worlds at once, 4 threads each; data in /data
   ```

   The key is made at the first start and kept in the volume (`/data/token`); set `WILD_TOKEN` to
   choose one yourself. `docker logs wildlife` shows it again at any time.

3. In the page, open **Settings** (the gear in the top bar), give the **Server URL** and the
   **Access key**, and press **Test**. A green dot and the server's cores and memory mean it is
   ready; **Run on server** then appears beside **Run here** when you start a world, and **Runs**
   lists the server's worlds beside the ones in your browser. A failed test says why: the server is
   unreachable, the key is wrong, or the page is on HTTPS and the server on HTTP (see HTTPS below).

Settings of the container (environment variables, `-e NAME=value`):

| Variable | Default | What |
| --- | --- | --- |
| `WILD_WORLDS` | 4 | Worlds that run at once; more wait for a free slot |
| `WILD_THREADS` | 0 | Threads a world (0: all the machine's cores, shared among the worlds) |
| `WILD_TOKEN` | made at the first start | The access key every request carries |
| `WILD_ORIGINS` | `*` | The pages allowed to call the server (CORS), comma-separated, for example `https://cadence.floatingpragma.ai` |
| `WILD_URL` | `http://localhost:8851` | The address the log prints (behind a proxy, the public one) |
| `WILD_PORT` | 8851 | The port inside the container |

Worlds live in the volume: `/data/worlds/<world>/` holds a world's frames (its newest two world
hours) and its newest three checkpoints (one every three world minutes, a wall minute apart at
least). **Pause** in the page's Runs writes a checkpoint and ends the world's process: a paused
world uses no CPU and goes on from that checkpoint at **Resume**. **Delete** ends the world's
process and removes its folder. When the container starts again, every world that was running goes
on from its newest checkpoint; what it lived after that checkpoint is lived again. On
`docker stop` each world writes a checkpoint and ends first, with no process left behind; give it
time with `docker stop -t 30 wildlife`.

## AWS, step by step

A spot instance is the cheapest way to run a large server for hours. Everything below is in one
region of the EC2 console.

1. **A key pair** (*EC2, Key pairs, Create key pair*): for SSH, to read the access key from the
   log. Keep the `.pem` file private.
2. **A security group** (*EC2, Security groups, Create security group*):
   - inbound TCP 443 and TCP 80 from anywhere (80 only lets the certificate be issued);
   - inbound TCP 22 from your own address only (*My IP*);
   - no inbound rule for 8851: the server listens on the instance itself, behind HTTPS.
3. **A domain name** for HTTPS: an `A` record such as `wildlife.example.org` pointing at the
   instance's address. An Elastic IP (*EC2, Elastic IPs, Allocate*) keeps the address the same
   across stops; associate it with the instance after the first launch. Without a domain of your
   own, use a tunnel instead (see HTTPS below).
4. **A launch template** (*EC2, Launch templates, Create launch template*):
   - image: Amazon Linux 2023 or Ubuntu 24.04 (64-bit x86, or Arm for a Graviton type);
   - instance type: a compute type, for example `c7a.8xlarge` (32 vCPUs) or `c7a.24xlarge` (96);
   - the key pair and the security group above; a 30 GB gp3 disk;
   - *Advanced details*: *Purchasing option* spot, *Interruption behavior* stop, and this
     *User data* (it installs Docker, builds the image, and starts the server and Caddy for HTTPS;
     replace the domain):

   ```
   #!/bin/bash
   set -e
   DOMAIN=wildlife.example.org
   dnf install -y docker git || (apt-get update && apt-get install -y docker.io git)
   systemctl enable --now docker
   git clone --depth 1 https://github.com/muellerberndt/cadence-demos.git /opt/demos
   docker build -f /opt/demos/wildlife/server/Dockerfile -t wildlife-server /opt/demos/wildlife
   docker run -d --name wildlife --restart unless-stopped -p 127.0.0.1:8851:8851 \
     -e WILD_URL=https://$DOMAIN -v wildlife-data:/data wildlife-server
   docker run -d --name caddy --restart unless-stopped --network host -v caddy-data:/data \
     caddy caddy reverse-proxy --from $DOMAIN --to 127.0.0.1:8851
   ```

5. **Launch** an instance from the template (*Actions, Launch instance from template*). The build
   takes a few minutes after the first boot. Then read the key:

   ```
   ssh -i my-key.pem ec2-user@wildlife.example.org 'sudo docker logs wildlife'
   ```

   (`ubuntu@` on Ubuntu.) In the page: Settings, `https://wildlife.example.org`, the key, Test.
6. **Cost**: *Stop* the instance when no world needs to run; its disk keeps the worlds and the key,
   and the worlds go on from their checkpoints at the next start. *Terminate* it to stop paying for
   the disk too (export the worlds you want to keep first: Runs, Export). AWS can take a spot
   instance back at any time; with *Interruption behavior* stop and a persistent spot request it
   starts again when capacity returns, and its worlds go on from their checkpoints.

## Other clouds

The same container runs on any Linux machine with Docker: Google Compute Engine, Azure virtual
machines, Hetzner, OVH, DigitalOcean, Scaleway and others. On each:

1. Create a Linux machine with a few cores or many (dedicated cores give a steadier speed than
   shared ones), and open TCP 80 and 443 in its firewall (and 22 for SSH).
2. Point a domain name at its address.
3. Install Docker (`curl -fsSL https://get.docker.com | sh`), then run the user data script of the
   AWS steps above as root: it builds the image and starts the server behind Caddy.
4. Read the key with `docker logs wildlife` and connect the page as above.

Most clouds offer a cheaper interruptible kind of machine (Google *Spot VMs*, Azure *Spot
Virtual Machines*); the worlds survive an interruption the same way, from their checkpoints.

## A home machine

Any computer with Docker and a few cores (Docker Desktop on macOS or Windows, Docker Engine on
Linux).

1. Build and run the image as in the quick start.
2. The page served from the same computer (`python -m http.server -d wildlife/web 8000`, then
   `http://localhost:8000`) connects to `http://localhost:8851`. The hosted page, served over
   HTTPS, can call `http://localhost:8851` too in most browsers, since a browser treats localhost
   as a secure address.
3. For another device (a laptop in the garden, a phone), the server needs an HTTPS address: a
   tunnel gives one without opening the router (see below).

## HTTPS

A page served over HTTPS (the hosted demo) can only call a server over HTTPS; the page's Test says
so when the address starts with `http://`. Two ways:

**Caddy** (a domain name pointing at the server, ports 80 and 443 open), as in the AWS steps:

```
docker run -d --name caddy --restart unless-stopped --network host \
  -v caddy-data:/data caddy caddy reverse-proxy --from wildlife.example.org --to 127.0.0.1:8851
```

Caddy gets and renews the certificate itself. Start the server with
`-e WILD_URL=https://wildlife.example.org` so its log prints that address.

**A tunnel** (no open port, no domain of your own): for example
`cloudflared tunnel --url http://localhost:8851` prints an `https://...trycloudflare.com` address
to give the page. A tunnel suits a home machine behind a router.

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
docker build -f wildlife/server/Dockerfile -t wildlife-server wildlife
docker stop -t 30 wildlife && docker rm wildlife
docker run -d --name wildlife --restart unless-stopped -p 8851:8851 -v wildlife-data:/data wildlife-server
```

The volume keeps the worlds and the access key; each running world goes on from its newest checkpoint.

## Troubleshooting

- **Test says "Unreachable"**: the address is wrong, the server is not running (`docker ps`,
  `docker logs wildlife`), a firewall closes the port, or `WILD_ORIGINS` leaves the page out.
- **Test says "Wrong access key"**: copy the key from `docker logs wildlife` (or `/data/token`).
- **Test says "Blocked"**: the page is on HTTPS and the server on HTTP, and the browser blocks the call; put HTTPS in front
  (Caddy or a tunnel) or serve the page yourself over HTTP.
- **A CORS error in the browser's console**: set `WILD_ORIGINS` to the page's origin, or `*`.
- **A world runs slower than asked**: the machine has too few cores for the worlds on it; run fewer
  worlds (`WILD_WORLDS`) or give each more threads (`WILD_THREADS`).
- **A world stopped by itself**: its animals died out (a world ends when none is left) or its run
  failed; `/data/worlds/<world>/run.log` says which.
- **The Server choice is grey**: its tooltip says why (the last Test's reason); the page tests the
  server again quietly at every load.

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
