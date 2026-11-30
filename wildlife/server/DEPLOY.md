# The Wildlife compute server

The compute server runs Wild worlds that keep living while nobody watches, several at once and
larger than a browser holds, and streams their frames to the Wildlife page. It is one Docker image
for amd64 and arm64, `ghcr.io/muellerberndt/wildlife-server`. The brains in it are built from
Cadence commit c38c001e (github.com/muellerberndt/cadence, cadence-net 0.104.3 with the native core), pinned by its full hash in the
`Dockerfile`.

Each world runs as a process of its own. A paused world writes its checkpoint and its process ends,
so it uses no CPU until it is resumed. `docker stop` checkpoints every world before the server
ends, and the next start goes on from those checkpoints.

- [Run it in 1 minute locally](#run-it-in-1-minute-locally)
- [Deploy on any machine or cloud](#deploy-on-any-machine-or-cloud)
- [Examples: a VPS, a home machine, AWS](#examples)
- [Connect the page](#connect-the-page)
- [The API](#the-api)
- [Settings](#settings)
- [Costs and sizing](#costs-and-sizing)
- [Updating](#updating)
- [Security](#security)
- [Troubleshooting](#troubleshooting)

## Run it in 1 minute locally

With Docker installed:

```
docker run -d --name wildlife -p 127.0.0.1:8851:8851 -v wildlife-data:/data \
  ghcr.io/muellerberndt/wildlife-server:latest
docker logs wildlife
```

The log prints the access key. Open the Wildlife page, then **Settings**: Server URL
`http://localhost:8851`, the access key, **Test**. Chrome and Firefox let a page served over HTTPS
call `http://localhost`; Safari does not, so in Safari serve the page yourself
(`python -m http.server 8000 --directory wildlife/web`, then `http://localhost:8000`).

From a checkout of this repository, `docker compose` does the same (`docker compose build` first
builds the image from the checkout instead of pulling it):

```
cd wildlife/server
docker compose up -d
docker compose logs wild          # the access key
docker compose stop               # every world checkpointed
```

The first start compiles the world's kernels in the background (under a minute); a world started
after that plays within seconds.

## Deploy on any machine or cloud

The server runs on any Linux machine with Docker whose ports 80 and 443 are reachable: a VPS from
Hetzner, OVH or DigitalOcean, a Google Cloud, Azure or AWS instance, a machine at work. A machine
with dedicated cores runs worlds at a steadier speed than one with shared cores. On it:

```
curl -fsSL https://get.docker.com | sh            # Docker, where it is missing
mkdir wildlife && cd wildlife
curl -fsSLO https://raw.githubusercontent.com/muellerberndt/cadence-demos/main/wildlife/server/docker-compose.yml
IP=$(curl -fsS https://api.ipify.org)
cat > .env <<EOF
COMPOSE_PROFILES=https
WILD_DOMAIN=${IP//./-}.sslip.io
WILD_URL=https://${IP//./-}.sslip.io
EOF
docker compose up -d
docker compose logs wild                           # the URL and the access key
```

With a domain of your own, point its DNS record at the machine and set `WILD_DOMAIN` (and
`WILD_URL`) to it. Caddy gets and renews the certificate itself.

`<ip with dashes>.sslip.io` names the machine's public address, so Caddy gets a Let's Encrypt
certificate for it with no domain of your own. The volumes keep the worlds, the key and the
certificate across restarts and updates.

## Examples

### Hetzner or any VPS

A dedicated-core server (for example Hetzner's CCX line) with Ubuntu or Debian: log in over SSH and
run the commands of [Deploy on any machine or cloud](#deploy-on-any-machine-or-cloud). Open ports
80 and 443 in the provider's firewall, if it has one.

### A home machine

Run it as in [Run it in 1 minute locally](#run-it-in-1-minute-locally): the page
on the same computer calls `http://localhost:8851`. To reach it from elsewhere without opening a
port, a tunnel gives an HTTPS address: `cloudflared tunnel --url http://localhost:8851` prints an
`https://...trycloudflare.com` address to give the page.

### AWS in 5 minutes, with one command

`deploy/aws.sh` does the steps above on AWS for you. You need an AWS account, the AWS CLI set up
with your credentials (`aws configure`), and a checkout of this repository. Then:

```
wildlife/server/deploy/aws.sh
```

The script asks once, then:

1. launches a spot instance (c7a.8xlarge, 32 vCPUs; when AWS has no spot capacity for it, the next
   type of a list) with Amazon Linux 2023 and a 40 GB disk;
2. makes a security group with ports 80 and 443 open and SSH open to your own address alone, and an
   SSH key kept in `~/.wildlife-aws/`;
3. installs Docker, starts the server and Caddy, and gets an HTTPS certificate for
   `<ip>.sslip.io` (a name that points at the instance's address; `--domain` sets your own);
4. waits until the server answers and prints its URL and access key, about three minutes after
   the command:

```
  Server URL:  https://203-0-113-7.sslip.io
  Access key:  q3V0...
```

The instance shuts itself down after 8 hours (`--hours N`, 0 for never), and a shutdown terminates
it. Everything the script makes is tagged `Project=wildlife`. It calls the AWS CLI, which reads your
credentials itself; the script never prints or copies them.

| Command | What |
| --- | --- |
| `deploy/aws.sh --type c7a.16xlarge` | a larger instance (64 vCPUs); `c7g.8xlarge` is an ARM (Graviton) one |
| `deploy/aws.sh --status` | the instance, its URL and its health |
| `deploy/aws.sh --stop` | every world writes its checkpoint, the newest ones are copied into `./wildlife-saved/`, the instance ends |
| `deploy/aws.sh --destroy` | the instance ends and its security group and key pair are removed (the worlds too) |
| `deploy/aws.sh --build` | builds the image on the instance from your checkout instead of pulling it |
| `deploy/aws.sh --help` | every option (`--region`, `--worlds`, `--disk`, `--on-demand`, `--name`) |

A spot instance cannot be stopped and started again, which is why `--stop` copies the worlds to
your computer before it ends the instance. Import a saved checkpoint in the page (Import, then on
the server) to go on with it. AWS can take a spot instance back at short notice; the worlds then
end with it, so `--stop` before a long break, or use `--on-demand`.

## Connect the page

1. In the Wildlife page, open **Settings** (the gear at the top right).
2. **Server URL**: the address the server printed (`https://...` for a server on the internet).
3. **Access key**: the key it printed. `docker compose logs wild`, or
   `docker compose exec wild python server/worldserver.py show-key`, prints it again.
4. **Test**. The page shows the server's cores, memory and worlds at once.
5. **New world**, a scenario, then **Remote server**. The world starts on the server and the page
   plays it. **Runs** lists every world on the server with Watch, Pause, Resume, Export and Delete.

The page keeps the URL and key in this browser only.

## The API

Every call but `/health` carries the key: `Authorization: Bearer <key>`, or `?key=<key>` in a file's
address. JSON in, JSON out.

| Call | What |
| --- | --- |
| `GET /health` | no key: version, cores, memory, worlds running, slots |
| `GET /status` | the above, the live world processes (pid, CPU, threads, memory), stray processes, disk |
| `GET /worlds` | the worlds, the speeds, the slots, the scenarios |
| `POST /worlds` | a new world: `{"preset", "name", "seed", "speed", "rules", "slots"}` |
| `POST /worlds/import?name=N` | a new world from a population file (the request's body) |
| `GET /worlds/<w>` | one world: state, world time, animals alive, speed reached, CPU, a sparkline |
| `POST /worlds/<w>/speed` | `{"speed": 1}`: 1, 2, 5, 10, 20, or 0 for as fast as the machine goes |
| `POST /worlds/<w>/pause` | its checkpoint written, then its process ends |
| `POST /worlds/<w>/resume` | on from its newest checkpoint |
| `POST /worlds/<w>/delete` | its process ended and its files removed (also `DELETE /worlds/<w>`) |
| `GET /worlds/<w>/export` | its newest checkpoint, a `.wild` population file |
| `GET /worlds/<w>/frames/index.json`, `opening.json`, `cNNNNNN.z` | the frame stream the page plays |
| `GET /species`, `POST /species`, `GET /species/<id>` | the server's species library (`.species` files) |
| `POST /species/<id>/rename`, `POST /species/<id>/delete` | |

A world's state is `waiting` (for a free slot), `running`, `pausing`, `paused`, `done` (its animals
died out) or `failed` (its `run.log` says why). Species slots, a lineage's rename while a world
runs, and a species saved from a world answer 501 where the image's library has no part for them
yet; `/health` lists what it has under `features`.

```
URL=https://203-0-113-7.sslip.io KEY=q3V0...
curl $URL/health
curl -H "Authorization: Bearer $KEY" $URL/status
curl -H "Authorization: Bearer $KEY" -d '{"preset": "feast_fear", "speed": 0}' $URL/worlds
curl -H "Authorization: Bearer $KEY" -X POST $URL/worlds/<w>/pause
curl -H "Authorization: Bearer $KEY" -X POST $URL/worlds/<w>/resume
curl -H "Authorization: Bearer $KEY" -o world.wild $URL/worlds/<w>/export
curl -H "Authorization: Bearer $KEY" -X DELETE $URL/worlds/<w>
```

## Settings

Environment variables of the `wild` service (in `.env` beside `docker-compose.yml`, or `-e` with
`docker run`):

| Variable | Default | What |
| --- | --- | --- |
| `WILD_WORLDS` | 4 | worlds that run at once; more wait for a free slot |
| `WILD_THREADS` | 0 | threads a world (0: the cores shared among the worlds) |
| `WILD_KEY` | made at the first start | the access key; unset, the key in the volume (`/data/key`) |
| `WILD_ORIGINS` | `*` | the pages allowed to call the server (CORS), comma-separated |
| `WILD_URL` | `http://localhost:8851` | the address the log prints |
| `WILD_DOMAIN` | | the name Caddy serves and gets a certificate for (`--profile https`) |
| `WILD_IMAGE` | `ghcr.io/muellerberndt/wildlife-server:latest` | the image compose runs |
| `WILD_LOCAL_PORT` | 8851 | the server's port on the machine (bound to 127.0.0.1) |
| `HTTP_PORT`, `HTTPS_PORT` | 80, 443 | Caddy's ports on the machine |
| `WILD_ROTATE_KEY` | | `1`: a new key at this start |

**A new access key**, in use at once, the old one refused from then on:

```
docker compose exec wild python server/worldserver.py rotate-key
```

Worlds live in the volume: `/data/worlds/<world>/` holds its frames (its newest two world hours),
its newest three checkpoints (one every three world minutes, a wall minute apart at least), its
`metrics.jsonl` and its `run.log`.

## Costs and sizing

A world's speed depends on its size and on the cores it gets. Measured speeds, in times the
world's own clock (more in `wildlife/evidence/speeds.json`):

| Scenario | Machine | Threads a world | Speed at Max |
| --- | --- | --- | --- |
| Foragers (`default`) | Apple M4 laptop, Docker, two worlds | 5 | 3 to 5x |
| Foragers (`default`) | AWS c7a.4xlarge (16 vCPUs) spot, one world running | 8 | 10 to 15x |
| Feast and fear (40 founders) | AWS c7a.24xlarge, four worlds | 24 | 24.8x |
| Feast and fear (300 founders) | AWS c7a.24xlarge, one world | 96 | 26.6x |
| Evolution v2 (240 founders) | Apple M-series laptop, one world | 4 | 0.6x |

A small scenario runs faster than its own clock on 4 to 8 cores; Evolution v2 and the large worlds
want 16 cores or more a world for real time, and many more for Max. `WILD_WORLDS` sets how many
share the machine. A world takes about 1 GB of memory.

A cloud machine costs its hourly price while it runs, plus its disk; a VPS has a fixed monthly
price; a home machine costs its electricity. On AWS, for example, a 40 GB disk costs about $0.13 a
day, and spot prices in us-east-1 on 2026-11-18 were, an hour: c7a.4xlarge $0.25, c7g.8xlarge
$0.39, c7a.8xlarge $0.49, c7a.16xlarge $0.74; a c7a.24xlarge cost about $1.02 an hour on 2026-11-17
(four worlds: about $0.26 an hour a world). `deploy/aws.sh`
prints the current spot price before it launches; the EC2 console lists them all.

## Updating

```
cd wildlife/server
docker compose pull            # the newest image
docker compose up -d           # each world checkpointed, then on from its checkpoint
```

With `deploy/aws.sh`: `--stop`, then `deploy/aws.sh` again, then Import the saved worlds. The volume
keeps the worlds, the species and the key across updates.

The image is built and published by `.github/workflows/wildlife-server.yml` for every change to
`wildlife/` on main: `:latest` and a tag of the commit (`:<7 hex>`). To build it yourself:

```
docker build -f wildlife/server/Dockerfile -t wildlife-server wildlife
docker buildx build --platform linux/amd64,linux/arm64 -f wildlife/server/Dockerfile -t <you>/wildlife-server --push wildlife
```

## Security

- The access key guards every call but `/health`. Anyone with the key can start, read and delete
  worlds; give it only to people you trust with your machine's cores. `rotate-key` replaces it.
- Serve the server over HTTPS (Caddy above, or a tunnel) whenever it is reachable from the internet,
  so the key travels encrypted. The compose file binds the server's own port to 127.0.0.1; only
  Caddy's ports 80 and 443 face the internet.
- `WILD_ORIGINS` limits which pages may call the server from a browser, for example
  `https://cadence.floatingpragma.ai`. The key is still required.
- `deploy/aws.sh` opens SSH to the address of the computer that ran it, and the instance ends
  itself after `--hours`.
- Uploads (population and species files) are limited to 512 MB (`WILD_MAX_UPLOAD_MB`).

## Troubleshooting

- **Test says "Unreachable"**: the URL is wrong, the server is not running (`docker compose ps`,
  `docker compose logs wild`), a firewall closes ports 80 and 443, or the certificate is not there
  yet (`docker compose logs caddy`; Caddy needs port 80 open for it).
- **"Wrong access key"**: `docker compose exec wild python server/worldserver.py show-key` prints it.
  With `WILD_KEY` set, that one counts.
- **The page is on HTTPS and the server on HTTP**: the browser blocks the call. Give the server
  HTTPS, or serve the page yourself over HTTP.
- **A CORS error in the browser's console**: set `WILD_ORIGINS` to the page's origin, or `*`.
- **A world runs slower than asked**: the machine has too few cores for the worlds on it. Run fewer
  at once (`WILD_WORLDS`) or a larger machine.
- **A world is `done` or `failed`**: its animals died out, or its run failed;
  `/data/worlds/<world>/run.log` says which.
- **Leftover processes**: `GET /status` lists every world process and any stray one;
  `docker exec <container> ps -eo pid,ppid,stat,nlwp,pcpu,args` shows them all. A paused world has none.
- **The AWS script stops at "does not answer"**: it prints the SSH command that shows the setup log
  and the containers' logs. `deploy/aws.sh --destroy` removes everything it made.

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
