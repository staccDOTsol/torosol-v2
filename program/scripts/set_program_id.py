#!/usr/bin/env python3
"""Update the single configurable program ID slot across toro-core-v2."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

B58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def b58decode(s: str) -> bytes:
    n = 0
    for ch in s:
        idx = B58_ALPHABET.find(ch)
        if idx < 0:
            raise ValueError(f"invalid base58 character: {ch!r}")
        n = n * 58 + idx
    raw = n.to_bytes((n.bit_length() + 7) // 8, "big") if n else b""
    pad = len(s) - len(s.lstrip("1"))
    return b"\x00" * pad + raw


def replace_one(path: Path, pattern: str, replacement: str) -> None:
    text = path.read_text()
    new_text, count = re.subn(pattern, replacement, text, flags=re.MULTILINE)
    if count == 0:
        raise RuntimeError(f"pattern not found in {path}: {pattern}")
    path.write_text(new_text)


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: set_program_id.py <BASE58_32BYTE_PUBKEY>", file=sys.stderr)
        return 2
    new_id = sys.argv[1].strip()
    raw = b58decode(new_id)
    if len(raw) != 32:
        print(f"error: decoded pubkey length is {len(raw)}, expected 32", file=sys.stderr)
        return 2

    root = Path(__file__).resolve().parent.parent
    is_placeholder = raw == b"TOROSOL_V2_PLACEHOLDER_DO_NOT_TX"

    build_path = root / "config" / "build.json"
    build = json.loads(build_path.read_text())
    build["program_id"] = new_id
    build["program_id_is_placeholder"] = is_placeholder
    build_path.write_text(json.dumps(build, indent=2) + "\n")

    tmpl_path = root / "config" / "deployment.template.json"
    tmpl = json.loads(tmpl_path.read_text())
    tmpl["program_id"] = new_id
    tmpl["program_id_is_placeholder"] = is_placeholder
    tmpl_path.write_text(json.dumps(tmpl, indent=2) + "\n")

    replace_one(
        root / "Anchor.toml",
        r'^toro_core_v2 = "[1-9A-HJ-NP-Za-km-z]+"$',
        f'toro_core_v2 = "{new_id}"',
    )
    replace_one(
        root / "crates" / "toro-common" / "src" / "lib.rs",
        r'pub const TORO_PROTOCOL_PROGRAM_ID: Address =\s+anchor_lang::address!\("[1-9A-HJ-NP-Za-km-z]+"\);',
        f'pub const TORO_PROTOCOL_PROGRAM_ID: Address =\n    anchor_lang::address!("{new_id}");',
    )
    replace_one(
        root / "programs" / "toro-core-v2" / "src" / "lib.rs",
        r'declare_id!\("[1-9A-HJ-NP-Za-km-z]+"\);',
        f'declare_id!("{new_id}");',
    )
    print(f"updated program_id slot to {new_id} (placeholder={is_placeholder})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
