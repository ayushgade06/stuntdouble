# Building and booting a StuntDouble QEMU x86_64 image (QNX SDP 8.0)

> Status: **pending: run on a licensed SDP.** These steps follow the QNX 8.0 `mkqnximage` reference
> (snippets in `local/snippets`, `--type=qemu`, `--run`, `--policy`). Nobody has run them end to end yet.
> Record the real output in `docs/PROGRESS.md` when you do.

Requirements:
- A **Linux** host (Ubuntu 22.04/24.04) with QNX SDP 8.0 installed through QNX Software Center, plus
  `qemu-system-x86`, `cmake` and `openssl`.
- CTI/target-image builds (`mkqnximage` and friends) need a real Linux host. They do not work from WSL.
  Windows users should use a Linux VM.
- QNX 8.0 has no APS, HAM, PPS, Qnet or io-pkt. Networking is io-sock, and the image does not use any of
  the others.

## 1. Build the target binaries

```sh
source ~/qnx800/qnxsdp-env.sh            # sets QNX_HOST / QNX_TARGET
cd ~/stuntdouble
scripts/build-target.sh x86_64           # -> build-qnx-x86_64/{sdd,sdctl,aebd,aebd-bug,tiltalarm,tiltalarm-bug,dev_smoke}
```

## 2. Create the image directory, token and snippets

```sh
export SD_REPO=~/stuntdouble
mkdir -p ~/qnx-sd-image/local/snippets && cd ~/qnx-sd-image
openssl rand -hex 32 > $SD_REPO/image/local-token.txt     # 32 random bytes = 64 hex chars; keep it out of git
chmod 600 $SD_REPO/image/local-token.txt

# PART 1 of image/buildfile.snippet: files on the /data partition
sed -n '/^# PART 1/,/^# PART 2/p' $SD_REPO/image/buildfile.snippet | grep -v '^#' | envsubst > local/snippets/data_files.custom

# PART 2: start sdd at the end of boot
cat > local/snippets/post_start.custom <<'EOF'
SD=/data/stuntdouble/bin
SDD_ARGS="-t /data/stuntdouble/token -P 60 -a can0=/dev/can0 -a imu0=/dev/imu0 -s $SD/aebd -s $SD/aebd-bug -s $SD/tiltalarm -s $SD/tiltalarm-bug"
SD_ON=""                      # set to "on -T sdd_t" when the image is built with --policy (step 3b)
$SD_ON $SD/sdd $SDD_ARGS &
waitfor /dev/stuntdouble/ctl 5 && echo "StuntDouble sdd ready on :7357"
EOF
```

`envsubst` expands `${SD_REPO}` so the paths in `data_files.custom` are absolute and the build does not
depend on mkifs expanding environment variables.

## 3a. Build and boot (no security policy)

```sh
mkqnximage --type=qemu --arch=x86_64 --hostname=stuntdouble --ssh-ident=$HOME/.ssh/id_ed25519.pub --build
mkqnximage --run=-h                   # headless; console in output/qemu.out
mkqnximage --getip                    # guest IP for ssh / the sd CLI (bridged networking)
```

Check the image is ready:

```sh
ssh root@$(mkqnximage --getip) 'ls /dev/stuntdouble; pidin -p sdd threads; slog2info -b stuntdouble | tail'
```

## 3b. With the security policy enforced

```sh
secpolcompile $SD_REPO/target/sdd/secpol/sdd.secpol     # syntax check first (see secpolcompile -h for output options)
cd ~/qnx-sd-image && sed -i 's/^SD_ON=""/SD_ON="on -T sdd_t"/' local/snippets/post_start.custom
mkqnximage --type=qemu --arch=x86_64 --policy=$SD_REPO/target/sdd/secpol/sdd.secpol --build
```

`--policy` takes a policy file (see `mkqnximage --help=policy`). If your SDP's `mkqnximage` merges the
project policy with its own base policy, keep the base policy and append `sdd.secpol`. To see a denied
action, try to attach a path the policy does not list (expect `EPERM` in slog2):
`ssh root@<ip> '/data/stuntdouble/bin/sdd -t /data/stuntdouble/token -p 7358 -a can0=/dev/evil'`. This
second sdd also tries to attach `/dev/stuntdouble/*`, which the running daemon already owns, so stop the
running daemon first (`slay sdd`).

## 4. Alternative: QEMU with plain host port forwards

`mkqnximage --run` uses bridged networking. To get fixed `localhost` ports instead (ssh on :2222, bridge on
:7357), boot the same disk directly:

```sh
mkqnximage --stop
$SD_REPO/image/qemu-run.sh ~/qnx-sd-image       # check the disk file name in output/ first; override with QEMU_DISK=
```

Then on the host:

```sh
sd target add qemu 127.0.0.1:7357 --token-file $SD_REPO/image/local-token.txt
sd target ping qemu
```

The guest NIC model (`QEMU_NIC`, default `virtio-net-pci`) must match an io-sock driver in the image. If the
guest gets no address, look at `ifconfig` in the guest and try `QEMU_NIC=e1000`.

## 5. Update binaries without rebuilding the image

```sh
SD_TARGET=root@<ip> scripts/deploy.sh       # scp to /data/stuntdouble/bin, then restarts sdd
```
