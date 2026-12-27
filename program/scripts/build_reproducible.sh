#!/usr/bin/env bash
set -euo pipefail

# Deterministic sBPF build wrapper for toro-core-v2.
# Uses platform-tools rustc directly (no heavy cargo-build-sbf wrapper needed).
# Env overrides:
#   PLATFORM_TOOLS_DIR=/path/to/platform-tools (contains rust/bin/rustc and llvm/bin/llvm-strip)
#   TARGET_TRIPLE=sbpf-solana-solana (or sbpfv3-solana-solana)
#   CARGO_HOME_DIR=/root/.cargo
#   EXTRA_FEATURES="no-log-ix-name,vault-wrap"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PT_DIR="${PLATFORM_TOOLS_DIR:?set PLATFORM_TOOLS_DIR to unpacked platform-tools v1.57}"
TARGET="${TARGET_TRIPLE:-sbpfv3-solana-solana}"
FEATURES="${EXTRA_FEATURES:-no-log-ix-name,vault-wrap}"
CARGO_BIN="${CARGO_BIN:-cargo}"
CARGO_HOME_DIR="${CARGO_HOME:-$HOME/.cargo}"

CFG_ID="$(python3 -c "import json; print(json.load(open('$ROOT/config/build.json'))['program_id'])")"
SRC_ID="$(python3 -c "import re; m=re.search(r'declare_id!\(\"([^\"]+)\"\);', open('$ROOT/programs/toro-core-v2/src/lib.rs').read()); print(m.group(1) if m else '')")"
CMN_ID="$(python3 -c "import re; m=re.search(r'TORO_PROTOCOL_PROGRAM_ID: Address =\s+anchor_lang::address!\(\"([^\"]+)\"\);', open('$ROOT/crates/toro-common/src/lib.rs').read()); print(m.group(1) if m else '')")"

if [[ "$CFG_ID" != "$SRC_ID" || "$CFG_ID" != "$CMN_ID" ]]; then
  echo "ERROR: program_id mismatch: config=$CFG_ID lib.rs=$SRC_ID common=$CMN_ID" >&2
  exit 1
fi

export SOURCE_DATE_EPOCH=0
export TZ=UTC
export LC_ALL=C
export RUSTC="$PT_DIR/rust/bin/rustc"
export CARGO_INCREMENTAL=0
export RUSTFLAGS="--remap-path-prefix=$ROOT=/src/torosol-v2-program --remap-path-prefix=$CARGO_HOME_DIR=/cargo -C metadata=toro-core-v2"

"$CARGO_BIN" build \
  --manifest-path "$ROOT/Cargo.toml" \
  -p toro-core-v2 \
  --lib \
  --release \
  --locked \
  --target "$TARGET" \
  --no-default-features \
  --features "$FEATURES"

RAW_SO="$ROOT/target/$TARGET/release/toro_core_v2.so"
OUT_DIR="$ROOT/artifacts"
mkdir -p "$OUT_DIR"
OUT_SO="$OUT_DIR/toro_core_v2.so"

if [[ -x "$PT_DIR/llvm/bin/llvm-strip" ]]; then
  "$PT_DIR/llvm/bin/llvm-strip" --strip-all -o "$OUT_SO" "$RAW_SO"
else
  cp "$RAW_SO" "$OUT_SO"
fi

python3 "$ROOT/scripts/verify_programdata.py" --elf "$OUT_SO"
