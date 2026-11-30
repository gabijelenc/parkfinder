#!/usr/bin/env bash
set -eu
# Stop the loopback server separately with Ctrl+C in its terminal.
# Removes only this disposable synthetic laboratory.
docker rm -f -v pf-v3-academic-http pf-v3-academic-rest pf-v3-academic-pg
docker network rm pf-v3-academic
