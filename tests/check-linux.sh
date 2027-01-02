#!/bin/sh
# Checks the Linux package in an empty container without a network, and the image protomonitor:latest: the page opens, and
# the program starts again with a loaded ICD and keeps it.
# Usage: tests/check-linux.sh <ProtoMonitor-linux-x64.tar.gz>. Build tests/Bakery first.
set -eu
package=$(realpath "$1")
cd "$(dirname "$0")/.."
work=$(mktemp -d)
name=proto-monitor-check

clean() {
  docker rm -f $name > /dev/null 2>&1 || true
  docker volume rm $name > /dev/null 2>&1 || true
  rm -rf "$work"
}
trap clean EXIT
docker rm -f $name > /dev/null 2>&1 || true
docker volume rm $name > /dev/null 2>&1 || true

ask() {
  docker run --rm --network container:$name -v "$PWD/tests/Bakery/dist:/icd:ro" buildpack-deps:noble-curl \
    curl -fsS --retry 30 --retry-delay 1 --retry-all-errors "$@"
}

use() {
  ask http://localhost:5000/ | grep -q '<div id="root">' || { docker logs $name; exit 1; }
  ask -F file=@/icd/Bakery.1.0.0.nupkg http://localhost:5000/api/icd > /dev/null
  sleep 3
  ask http://localhost:5000/api/about | grep -q '"icdName":"Bakery"' || { docker logs $name; exit 1; }
}

kept() {
  docker rm -f $name > /dev/null
  "$1"
  ask http://localhost:5000/api/about | grep -q '"icdName":"Bakery"' || { docker logs $name; exit 1; }
  docker rm -f $name > /dev/null
}

run_package() {
  docker run -d --name $name --network none --user "$(id -u):$(id -g)" -e HOME=/work/home -v "$work:/work" \
    buildpack-deps:noble-curl /work/ProtoMonitor/ProtoMonitor --Browser false > /dev/null
}

run_image() {
  docker run -d --name $name --network none -v $name:/app/plugin protomonitor:latest > /dev/null
}

echo "The Linux package"
tar -xzf "$package" -C "$work"
mkdir "$work/home"
run_package
use
kept run_package

echo "The image"
run_image
use
kept run_image
echo "Both work."
