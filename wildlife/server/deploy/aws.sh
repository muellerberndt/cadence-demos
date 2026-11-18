#!/usr/bin/env bash
# The Wildlife compute server on AWS, in one command, with your own AWS CLI credentials.
#
#   deploy/aws.sh                  a spot instance with the server behind HTTPS; prints its address and key
#   deploy/aws.sh --status         what runs, its address, its health
#   deploy/aws.sh --stop           every world's newest checkpoint copied to this computer, then the instance ends
#   deploy/aws.sh --destroy        the instance ended, its security group and its SSH key removed
#
# Options:
#   --type T        instance type (default c7a.8xlarge; when AWS has no spot capacity for it, the
#                   next of c6a.8xlarge c7i.8xlarge m7a.8xlarge c7g.8xlarge c6i.8xlarge c5a.8xlarge)
#   --region R      AWS region (default: the AWS CLI's region, else us-east-1)
#   --hours H       the instance shuts down and ends after H hours (default 8; 0: never)
#   --worlds N      worlds that run at once (default: one for every 8 cores)
#   --domain D      a domain name of your own, pointed at the instance (default: <ip>.sslip.io)
#   --image I       the server image (default ghcr.io/muellerberndt/wildlife-server:latest)
#   --build         build the image on the instance from this checkout instead of pulling it
#   --name N        a name, for more than one server (default: wildlife)
#   --disk G        disk size in GB (default 40)
#   --on-demand     an on-demand instance instead of spot (about three times the price)
#   --yes           no question before launching
#
# The instance runs Amazon Linux 2023, Docker, the server and Caddy (server/docker-compose.yml).
# Its security group lets in ports 80 and 443 from anywhere and SSH from this computer's address
# alone. When it shuts down (--hours, or `sudo shutdown -h now` on it), it terminates. Everything it
# makes is tagged Project=wildlife and wildlife:name=<name>. The script keeps its SSH key and the
# server's address in ~/.wildlife-aws/. It never prints or copies your AWS credentials: it calls
# the AWS CLI, which reads them itself.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$(dirname "$HERE")"           # wildlife/server
DEMO_DIR="$(dirname "$SERVER_DIR")"       # wildlife
FALLBACK_TYPES="c7a.8xlarge c6a.8xlarge c7i.8xlarge m7a.8xlarge c7g.8xlarge c6i.8xlarge c5a.8xlarge"
COMPOSE_VERSION=v2.29.7

ACTION=up TYPE="" REGION="" HOURS=8 WORLDS="" DOMAIN="" BUILD=0 NAME=wildlife DISK=40 YES=0 MARKET=spot
IMAGE="ghcr.io/muellerberndt/wildlife-server:latest"
while [ $# -gt 0 ]; do
  case "$1" in
    --type) TYPE="$2"; shift 2 ;;
    --region) REGION="$2"; shift 2 ;;
    --hours) HOURS="$2"; shift 2 ;;
    --worlds) WORLDS="$2"; shift 2 ;;
    --domain) DOMAIN="$2"; shift 2 ;;
    --image) IMAGE="$2"; shift 2 ;;
    --build) BUILD=1; shift ;;
    --name) NAME="$2"; shift 2 ;;
    --disk) DISK="$2"; shift 2 ;;
    --on-demand) MARKET=on-demand; shift ;;
    --yes|-y) YES=1; shift ;;
    --status) ACTION=status; shift ;;
    --stop) ACTION=stop; shift ;;
    --destroy) ACTION=destroy; shift ;;
    -h|--help) sed -n '2,30p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
done
[[ "$NAME" =~ ^[a-z0-9-]{1,32}$ ]] || { echo "--name: lowercase letters, digits and dashes" >&2; exit 2; }
[[ "$HOURS" =~ ^[0-9]+$ ]] || { echo "--hours: whole hours" >&2; exit 2; }
[[ -z "$WORLDS" || "$WORLDS" =~ ^[0-9]+$ ]] || { echo "--worlds: a number" >&2; exit 2; }

command -v aws >/dev/null || { echo "This needs the AWS CLI (https://aws.amazon.com/cli/), set up with 'aws configure'." >&2; exit 1; }
REGION="${REGION:-$(aws configure get region 2>/dev/null || true)}"
REGION="${REGION:-us-east-1}"
export AWS_DEFAULT_REGION="$REGION" AWS_PAGER=""
STATE="${WILDLIFE_AWS_HOME:-$HOME/.wildlife-aws}/$NAME-$REGION"
TAG="wildlife:name"
SG_NAME="wildlife-$NAME"
KEY_NAME="wildlife-$NAME"
say() { printf '%s\n' "$*" >&2; }
ec2() { aws ec2 "$@"; }

instances() {  # the stack's instances that have not ended
  ec2 describe-instances --filters "Name=tag:$TAG,Values=$NAME" "Name=instance-state-name,Values=pending,running,stopping,stopped" \
    --query 'Reservations[].Instances[].InstanceId' --output text
}
ssh_to() {  # ssh to the instance, with the key this script made
  local ip="$1"; shift
  ssh -i "$STATE/ssh-key" -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$STATE/known_hosts" \
    -o ConnectTimeout=10 -o BatchMode=yes -o LogLevel=ERROR "ec2-user@$ip" "$@"
}
public_ip() { ec2 describe-instances --instance-ids "$1" --query 'Reservations[0].Instances[0].PublicIpAddress' --output text; }
host_of() { local d; d=$(cat "$STATE/domain" 2>/dev/null || true); if [ -n "$d" ]; then echo "$d"; else echo "${1//./-}.sslip.io"; fi; }

# -- --status ----------------------------------------------------------------------------------------
if [ "$ACTION" = status ]; then
  ids=$(instances)
  [ -n "$ids" ] || { say "No Wildlife server named '$NAME' in $REGION."; exit 0; }
  for id in $ids; do
    read -r st ty ip launched <<<"$(ec2 describe-instances --instance-ids "$id" \
      --query 'Reservations[0].Instances[0].[State.Name,InstanceType,PublicIpAddress,LaunchTime]' --output text)"
    say "$id  $ty  $st  launched $launched"
    if [ "$ip" != None ]; then
      host=$(host_of "$ip"); say "  https://$host"
      if h=$(curl -fsS --max-time 8 "https://$host/health"); then say "  $h"; else say "  (the server does not answer yet)"; fi
    fi
  done
  exit 0
fi

# -- --stop / --destroy ------------------------------------------------------------------------------
terminate_all() {
  local ids; ids=$(instances)
  if [ -n "$ids" ]; then
    say "Terminating $ids ..."
    ec2 terminate-instances --instance-ids $ids >/dev/null   # a one-time spot request ends with its instance
    ec2 wait instance-terminated --instance-ids $ids
    say "Terminated: $ids"
  fi
}
if [ "$ACTION" = stop ]; then
  ids=$(instances)
  [ -n "$ids" ] || { say "No Wildlife server named '$NAME' in $REGION."; exit 0; }
  id=${ids%% *}; ip=$(public_ip "$id")
  if [ -f "$STATE/ssh-key" ] && [ "$ip" != None ]; then
    out="${WILDLIFE_SAVE_DIR:-$PWD/wildlife-saved}/$NAME-$(date +%Y%m%d-%H%M%S)"
    mkdir -p "$out"
    say "Every world writes its checkpoint and the server stops ..."
    ssh_to "$ip" 'sudo bash -s' <<'REMOTE' | tar -xf - -C "$out"
cd /opt/wildlife/server && docker compose stop -t 90 wild >/dev/null 2>&1
cd "$(docker volume inspect wildlife_wild-data --format '{{.Mountpoint}}')"
files="worlds.json"
for w in worlds/*/; do f=$(ls "$w"checkpoint-*.wild 2>/dev/null | tail -1); [ -n "$f" ] && files="$files $f"; done
[ -d species ] && files="$files species"
tar -cf - $files
REMOTE
    say "Saved into $out: each world's newest checkpoint (worlds/<world>/checkpoint-*.wild; Import one in the page to go on with it)."
  else
    say "No SSH key for this server on this computer: the worlds are not copied."
  fi
  terminate_all
  say "The security group and the key pair stay for the next launch (they cost nothing); --destroy removes them."
  exit 0
fi
if [ "$ACTION" = destroy ]; then
  terminate_all
  for g in $(ec2 describe-security-groups --filters "Name=group-name,Values=$SG_NAME" "Name=tag:$TAG,Values=$NAME" \
      --query 'SecurityGroups[].GroupId' --output text 2>/dev/null || true); do
    ec2 delete-security-group --group-id "$g" >/dev/null && say "Security group $g removed."
  done
  if ec2 describe-key-pairs --key-names "$KEY_NAME" >/dev/null 2>&1; then
    ec2 delete-key-pair --key-name "$KEY_NAME" >/dev/null && say "Key pair $KEY_NAME removed."
  fi
  rm -rf "$STATE"
  left=$(instances)
  if [ -z "$left" ]; then say "Nothing of '$NAME' is left in $REGION."; else say "Still there: $left"; exit 1; fi
  exit 0
fi

# -- up ----------------------------------------------------------------------------------------------
[ -z "$(instances)" ] || { say "A server named '$NAME' runs already in $REGION: deploy/aws.sh --status, or --name another."; exit 1; }
aws sts get-caller-identity --query Account --output text >/dev/null \
  || { say "The AWS CLI has no working credentials: run 'aws configure' first."; exit 1; }
MYIP=$(curl -fsS --max-time 10 https://checkip.amazonaws.com | tr -d '[:space:]')
[[ "$MYIP" =~ ^[0-9.]+$ ]] || { say "Could not find this computer's public address."; exit 1; }
mkdir -p "$STATE"; chmod 700 "$STATE"
printf '%s' "$DOMAIN" >"$STATE/domain"
TYPES="$FALLBACK_TYPES"
[ -n "$TYPE" ] && TYPES="$TYPE $(echo "$FALLBACK_TYPES" | tr ' ' '\n' | grep -vx "$TYPE" | tr '\n' ' ')"

price() {  # the lowest spot price of a type in the region now, $ an hour
  ec2 describe-spot-price-history --instance-types "$1" --product-descriptions "Linux/UNIX" \
    --start-time "$(date -u +%Y-%m-%dT%H:%M:%S)" --query 'SpotPriceHistory[].SpotPrice' --output text 2>/dev/null \
    | tr '\t' '\n' | sort -n | head -1
}
first=${TYPES%% *}
if [ "$MARKET" = spot ]; then p=$(price "$first"); pricing="spot, about \$${p:-?} an hour now"; else pricing="on-demand"; fi
say "A Wildlife server: $first ($pricing) in $REGION; it ends itself after ${HOURS} h (0: never)."
if [ "$YES" != 1 ]; then
  read -r -p "Launch it? [y/N] " ok </dev/tty; [[ "$ok" =~ ^[yY] ]] || exit 1
fi

# the SSH key (on this computer only) and the security group
[ -f "$STATE/ssh-key" ] || ssh-keygen -q -t ed25519 -N "" -C "wildlife-$NAME" -f "$STATE/ssh-key"
ec2 describe-key-pairs --key-names "$KEY_NAME" >/dev/null 2>&1 && ec2 delete-key-pair --key-name "$KEY_NAME" >/dev/null
ec2 import-key-pair --key-name "$KEY_NAME" --public-key-material "fileb://$STATE/ssh-key.pub" \
  --tag-specifications "ResourceType=key-pair,Tags=[{Key=Project,Value=wildlife},{Key=$TAG,Value=$NAME}]" >/dev/null
VPC=$(ec2 describe-vpcs --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
[ "$VPC" != None ] || { say "This region has no default VPC; make one with 'aws ec2 create-default-vpc'."; exit 1; }
SG=$(ec2 describe-security-groups --filters "Name=group-name,Values=$SG_NAME" "Name=vpc-id,Values=$VPC" --query 'SecurityGroups[0].GroupId' --output text)
if [ "$SG" = None ]; then
  SG=$(ec2 create-security-group --group-name "$SG_NAME" --description "Wildlife compute server: 80 and 443 open, SSH from one address" \
    --vpc-id "$VPC" --tag-specifications "ResourceType=security-group,Tags=[{Key=Project,Value=wildlife},{Key=$TAG,Value=$NAME}]" \
    --query GroupId --output text)
  ec2 authorize-security-group-ingress --group-id "$SG" --ip-permissions \
    "IpProtocol=tcp,FromPort=80,ToPort=80,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]" \
    "IpProtocol=tcp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]" >/dev/null
fi
# SSH from this computer's address alone (an older address removed)
for old in $(ec2 describe-security-groups --group-ids "$SG" --query 'SecurityGroups[0].IpPermissions[?FromPort==`22`].IpRanges[].CidrIp' --output text); do
  [ "$old" = "$MYIP/32" ] || ec2 revoke-security-group-ingress --group-id "$SG" --protocol tcp --port 22 --cidr "$old" >/dev/null
done
ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 22 --cidr "$MYIP/32" >/dev/null 2>&1 || true

# what the instance does at its first boot
COMPOSE_B64=$(base64 <"$SERVER_DIR/docker-compose.yml" | tr -d '\n')
RUN_IMAGE="$IMAGE"; [ "$BUILD" = 1 ] && RUN_IMAGE=wildlife-server:local
cat >"$STATE/user-data.sh" <<EOF
#!/bin/bash
set -euo pipefail
exec >>/var/log/wildlife-setup.log 2>&1
echo "setup begins \$(date -u)"
if [ "$HOURS" -gt 0 ]; then shutdown -h +$((HOURS * 60)) "Wildlife: the --hours limit"; fi
dnf install -y -q docker
systemctl enable --now docker
usermod -aG docker ec2-user
case "\$(uname -m)" in aarch64) ca=aarch64 ;; *) ca=x86_64 ;; esac
mkdir -p /usr/local/lib/docker/cli-plugins
curl -fsSL --retry 5 "https://github.com/docker/compose/releases/download/$COMPOSE_VERSION/docker-compose-linux-\$ca" \\
  -o /usr/local/lib/docker/cli-plugins/docker-compose
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
T=\$(curl -fsS -X PUT http://169.254.169.254/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 300")
IP=\$(curl -fsS -H "X-aws-ec2-metadata-token: \$T" http://169.254.169.254/latest/meta-data/public-ipv4)
HOST="$DOMAIN"; [ -n "\$HOST" ] || HOST="\${IP//./-}.sslip.io"
WORLDS="$WORLDS"; [ -n "\$WORLDS" ] || WORLDS=\$(( \$(nproc) / 8 > 0 ? \$(nproc) / 8 : 1 ))
mkdir -p /opt/wildlife/server
echo "$COMPOSE_B64" | base64 -d >/opt/wildlife/server/docker-compose.yml
cat >/opt/wildlife/server/.env <<ENV
COMPOSE_PROFILES=https
WILD_IMAGE=$RUN_IMAGE
WILD_DOMAIN=\$HOST
WILD_URL=https://\$HOST
WILD_WORLDS=\$WORLDS
ENV
if [ "$BUILD" != 1 ]; then
  cd /opt/wildlife/server && docker compose pull -q && docker compose up -d
fi
echo "setup done \$(date -u)"
EOF

T0=$(date +%s)
ID=""
for ty in $TYPES; do
  arch=$(ec2 describe-instance-types --instance-types "$ty" --query 'InstanceTypes[0].ProcessorInfo.SupportedArchitectures[0]' --output text 2>/dev/null || echo none)
  case "$arch" in x86_64|arm64) ;; *) say "$ty: not offered in $REGION"; continue ;; esac
  ami=$(aws ssm get-parameter --name "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-$arch" --query Parameter.Value --output text)
  market=()
  [ "$MARKET" = spot ] && market=(--instance-market-options 'MarketType=spot,SpotOptions={SpotInstanceType=one-time,InstanceInterruptionBehavior=terminate}')
  say "Launching $ty ($arch, $MARKET) ..."
  if out=$(ec2 run-instances --image-id "$ami" --instance-type "$ty" --key-name "$KEY_NAME" --security-group-ids "$SG" \
      ${market[@]+"${market[@]}"} --instance-initiated-shutdown-behavior terminate \
      --metadata-options "HttpTokens=required,HttpEndpoint=enabled" \
      --block-device-mappings "DeviceName=/dev/xvda,Ebs={VolumeSize=$DISK,VolumeType=gp3,DeleteOnTermination=true}" \
      --user-data "file://$STATE/user-data.sh" \
      --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=wildlife-$NAME},{Key=Project,Value=wildlife},{Key=$TAG,Value=$NAME}]" \
                           "ResourceType=volume,Tags=[{Key=Name,Value=wildlife-$NAME},{Key=Project,Value=wildlife},{Key=$TAG,Value=$NAME}]" \
      --query 'Instances[0].InstanceId' --output text 2>&1); then
    ID="$out"; TYPE="$ty"; break
  fi
  case "$out" in
    *InsufficientInstanceCapacity*|*SpotMaxPriceTooLow*|*Unsupported*|*capacity*|*MaxSpotInstanceCountExceeded*|*VcpuLimitExceeded*)
      say "  not now: $(echo "$out" | tail -1 | cut -c1-160)"; continue ;;
    *) say "$out"; exit 1 ;;
  esac
done
[ -n "$ID" ] || { say "None of $TYPES could be launched in $REGION now. Try --type, --region or --on-demand."; exit 1; }
echo "$ID" >"$STATE/instance"
if [ "$MARKET" = spot ]; then
  sir=$(ec2 describe-instances --instance-ids "$ID" --query 'Reservations[0].Instances[0].SpotInstanceRequestId' --output text 2>/dev/null || true)
  if [ -n "$sir" ] && [ "$sir" != None ]; then ec2 create-tags --resources "$sir" --tags Key=Project,Value=wildlife "Key=$TAG,Value=$NAME" || true; fi
fi
say "Instance $ID ($TYPE) launched; waiting for it to run ..."
ec2 wait instance-running --instance-ids "$ID"
IP=$(public_ip "$ID")
HOST=$(host_of "$IP")
say "Running at $IP. Docker and the server come up next (two to four minutes) ..."

wait_ssh() {
  for _ in $(seq 1 60); do ssh_to "$IP" true 2>/dev/null && return 0; sleep 5; done
  say "SSH does not answer."; return 1
}
if [ "$BUILD" = 1 ]; then
  wait_ssh
  for _ in $(seq 1 90); do ssh_to "$IP" 'grep -q "setup done" /var/log/wildlife-setup.log 2>/dev/null' && break; sleep 5; done
  say "Copying the source and building the image on the instance ..."
  COPYFILE_DISABLE=1 tar -C "$DEMO_DIR" --exclude core/target --exclude core/cadence -czf - .dockerignore core wild configs instincts server \
    | ssh_to "$IP" 'sudo tar -xzf - -C /opt/wildlife 2>/dev/null'
  ssh_to "$IP" 'cd /opt/wildlife && sudo docker build -q -f server/Dockerfile -t wildlife-server:local . >/dev/null && cd server && sudo docker compose up -d 2>&1 | tail -2' >&2
fi

say "Waiting for https://$HOST to answer (its certificate comes at the first start) ..."
ok=0
for _ in $(seq 1 120); do
  if curl -fsS --max-time 5 "https://$HOST/health" >/dev/null 2>&1; then ok=1; break; fi
  sleep 5
done
if [ "$ok" != 1 ]; then
  say "The server does not answer at https://$HOST yet. Look on the instance:"
  say "  ssh -i $STATE/ssh-key ec2-user@$IP 'sudo tail -50 /var/log/wildlife-setup.log; cd /opt/wildlife/server && sudo docker compose logs --tail 50'"
  exit 1
fi
KEY=""
if wait_ssh 2>/dev/null; then
  KEY=$(ssh_to "$IP" 'cd /opt/wildlife/server && sudo docker compose exec -T wild python server/worldserver.py show-key' 2>/dev/null | tr -d '\r\n')
fi
health=$(curl -fsS --max-time 5 "https://$HOST/health")
cores=$(echo "$health" | sed -n 's/.*"cores": \([0-9]*\).*/\1/p'); slots=$(echo "$health" | sed -n 's/.*"worlds_at_once": \([0-9]*\).*/\1/p')
printf 'https://%s\n' "$HOST" >"$STATE/url"
cat <<EOF

The Wildlife server is up after $(( $(date +%s) - T0 )) s: $TYPE ($ID), $cores cores, $slots worlds at once.

  Server URL:  https://$HOST
  Access key:  $KEY

In the Wildlife page: Settings, the URL and the key, Test; then start a world on the server.
The instance ends itself after ${HOURS} h (0: never).
  deploy/aws.sh --status     its address and health
  deploy/aws.sh --stop       each world's newest checkpoint copied here, then the instance ends
  deploy/aws.sh --destroy    the instance, its security group and its key removed (the worlds too)
  ssh -i $STATE/ssh-key ec2-user@$IP
EOF
