#!/bin/sh
set -eu
cd "$(dirname "$0")"
export RUSTFLAGS="-C link-arg=--max-memory=100663296"
cargo build --locked --release --target wasm32-wasip1
cp target/wasm32-wasip1/release/himotoku_archive.wasm archive.wasm
chmod 644 archive.wasm
