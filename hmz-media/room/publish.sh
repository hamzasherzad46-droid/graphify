#!/bin/sh
# Bake folder -> public/room. Usage: PYTHON=python room/publish.sh <bake dir>
set -e
cd "$(dirname "$0")/.."
${PYTHON:-python3} room/pack.py "$1" public/room 2048
npx gltf-transform weld "$1/room-raw.glb" "$1/welded.glb"
npx gltf-transform meshopt "$1/welded.glb" public/room/room.glb --quantize-position 14
du -sh public/room
