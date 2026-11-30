#!/usr/bin/env bash
set -eu
# Stop the loopback server separately with Ctrl+C in its terminal.
# Removes only this disposable synthetic laboratory.
pfnet=${PF_LOCAL_PREFIX:-pf-v3-uat}
case "$pfnet" in pf-*[!a-z0-9-]*|*[!a-z0-9-]*|"") exit 1;; esac
docker rm -f -v "$pfnet-http" "$pfnet-rest" "$pfnet-pg"
docker network rm "$pfnet"
