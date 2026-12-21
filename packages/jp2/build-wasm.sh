#!/bin/sh
# Requires zig 0.14.1 and rustup target add wasm32-wasip1.
set -eu
cd "$(dirname "$0")"
export CRATE_CC_NO_DEFAULTS=1
export CC_wasm32_wasip1="zig cc -target wasm32-wasi"
export AR_wasm32_wasip1="zig ar"
export CFLAGS_wasm32_wasip1="-Os -D_WASI_EMULATED_PROCESS_CLOCKS -DNDEBUG -I$PWD/wasm-include"
export RUSTFLAGS="-C link-arg=--max-memory=536870912"
cargo build --locked --release --target wasm32-wasip1
cp target/wasm32-wasip1/release/himotoku_jp2.wasm codec.wasm
chmod 644 codec.wasm
