#!/usr/bin/env python3
"""Verify Upgradeable BPF Loader ProgramData SHA-256 (incl. trailing zero padding) and immutability.

Pure Python 3 stdlib, zero private keys, read-only RPC only.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import struct
import sys
import urllib.request
from pathlib import Path

BPF_LOADER_UPGRADEABLE = "BPFLoaderUpgradeab1e11111111111111111111111"
DEFAULT_RPC = "https://api.mainnet-beta.solana.com"
PROGRAMDATA_HEADER_LEN = 45
# Live mainnet rent constant measured via getMinimumBalanceForRentExemption on 2026-12-27:
# 2575 lamports/byte including 128-byte account overhead (use --use-rpc-rent for live RPC value).
RENT_LAMPORTS_PER_BYTE = 2575
ACCOUNT_STORAGE_OVERHEAD = 128

B58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def b58encode(raw: bytes) -> str:
    n = int.from_bytes(raw, "big")
    out = ""
    while n:
        n, r = divmod(n, 58)
        out = B58_ALPHABET[r] + out
    pad = len(raw) - len(raw.lstrip(b"\x00"))
    return "1" * pad + out


def rent_exempt_minimum(data_len: int) -> int:
    return (ACCOUNT_STORAGE_OVERHEAD + data_len) * RENT_LAMPORTS_PER_BYTE


def rpc_get_rent_exemption(rpc_url: str, data_len: int) -> int:
    body = json.dumps(
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getMinimumBalanceForRentExemption",
            "params": [data_len],
        }
    ).encode()
    req = urllib.request.Request(rpc_url, data=body, headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        payload = json.loads(resp.read().decode())
    if "error" in payload:
        raise RuntimeError(f"RPC error: {payload['error']}")
    return int(payload["result"])


def rpc_get_account_data(rpc_url: str, pubkey: str) -> tuple[str, bytes, int]:
    body = json.dumps(
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "getAccountInfo",
            "params": [pubkey, {"encoding": "base64", "commitment": "finalized"}],
        }
    ).encode()
    req = urllib.request.Request(
        rpc_url,
        data=body,
        headers={"content-type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        payload = json.loads(resp.read().decode())
    if "error" in payload:
        raise RuntimeError(f"RPC error: {payload['error']}")
    value = payload.get("result", {}).get("value")
    if value is None:
        raise RuntimeError(f"account not found: {pubkey}")
    owner = value["owner"]
    lamports = int(value["lamports"])
    raw = base64.b64decode(value["data"][0])
    return owner, raw, lamports


def parse_program_account(raw: bytes) -> str:
    if len(raw) < 36:
        raise ValueError(f"Program account too short: {len(raw)}")
    tag = struct.unpack_from("<I", raw, 0)[0]
    if tag != 2:
        raise ValueError(f"expected UpgradeableLoaderState::Program (2), got {tag}")
    return b58encode(raw[4:36])


def parse_programdata(raw: bytes) -> tuple[int, str | None, bytes]:
    if len(raw) < PROGRAMDATA_HEADER_LEN:
        raise ValueError(f"ProgramData account too short: {len(raw)}")
    tag = struct.unpack_from("<I", raw, 0)[0]
    if tag != 3:
        raise ValueError(f"expected UpgradeableLoaderState::ProgramData (3), got {tag}")
    deploy_slot = struct.unpack_from("<Q", raw, 4)[0]
    opt_tag = raw[12]
    if opt_tag == 0:
        upgrade_authority = None
    elif opt_tag == 1:
        upgrade_authority = b58encode(raw[13:45])
    else:
        raise ValueError(f"invalid upgrade_authority option tag: {opt_tag}")
    # Full ELF payload including any trailing zero padding written during deploy/extend.
    elf_payload = raw[PROGRAMDATA_HEADER_LEN:]
    return deploy_slot, upgrade_authority, elf_payload


def pad_elf(data: bytes, target_len: int | None) -> bytes:
    if target_len is None:
        return data
    if target_len < len(data):
        raise ValueError(f"target zero_pad_bytes {target_len} < ELF length {len(data)}; never truncate")
    return data + b"\x00" * (target_len - len(data))


def check_sbpf_version(data: bytes) -> int | None:
    if len(data) < 52 or data[:4] != b"\x7fELF":
        return None
    return struct.unpack_from("<I", data, 48)[0]


def main() -> int:
    ap = argparse.ArgumentParser(description="Verify ToroSOL v2 ELF / live ProgramData SHA-256 and immutability")
    ap.add_argument("--elf", type=Path, help="Local .so ELF path")
    ap.add_argument("--program-id", help="On-chain program pubkey to inspect via RPC")
    ap.add_argument("--rpc", default=DEFAULT_RPC, help="Solana RPC URL")
    ap.add_argument("--expected-sha256", help="Expected lowercase hex SHA-256 of ELF / ProgramData[45:]")
    ap.add_argument("--zero-pad-bytes", type=int, help="Optional zero-pad length applied to local --elf (never truncates)")
    ap.add_argument("--require-immutable", action="store_true", help="Fail unless upgrade_authority is None")
    ap.add_argument("--expect-mutable", action="store_true", help="Fail if upgrade_authority is already None")
    ap.add_argument("--use-rpc-rent", action="store_true", help="Fetch rent exemption live from --rpc instead of local constant")
    ap.add_argument("--json", action="store_true", help="Emit JSON report")
    args = ap.parse_args()

    if not args.elf and not args.program_id:
        ap.error("provide at least one of --elf or --program-id")

    report: dict = {"ok": True, "errors": []}

    local_sha = None
    if args.elf:
        raw_elf = args.elf.read_bytes()
        padded = pad_elf(raw_elf, args.zero_pad_bytes)
        local_sha = hashlib.sha256(padded).hexdigest()
        pd_len = PROGRAMDATA_HEADER_LEN + len(padded)
        prog_rent = rpc_get_rent_exemption(args.rpc, 36) if args.use_rpc_rent else rent_exempt_minimum(36)
        pd_rent = rpc_get_rent_exemption(args.rpc, pd_len) if args.use_rpc_rent else rent_exempt_minimum(pd_len)
        report["local_elf"] = {
            "path": str(args.elf),
            "raw_bytes": len(raw_elf),
            "padded_bytes": len(padded),
            "sha256": local_sha,
            "e_flags": check_sbpf_version(raw_elf),
            "programdata_account_bytes": pd_len,
            "program_rent_lamports": prog_rent,
            "programdata_rent_lamports": pd_rent,
            "total_rent_lamports": prog_rent + pd_rent,
            "total_rent_sol": round((prog_rent + pd_rent) / 1e9, 9),
        }

    onchain_sha = None
    if args.program_id:
        owner, prog_raw, prog_lamports = rpc_get_account_data(args.rpc, args.program_id)
        if owner != BPF_LOADER_UPGRADEABLE:
            report["ok"] = False
            report["errors"].append(f"unexpected program owner: {owner}")
        pd_pubkey = parse_program_account(prog_raw)
        pd_owner, pd_raw, pd_lamports = rpc_get_account_data(args.rpc, pd_pubkey)
        if pd_owner != BPF_LOADER_UPGRADEABLE:
            report["ok"] = False
            report["errors"].append(f"unexpected programdata owner: {pd_owner}")
        deploy_slot, upgrade_auth, elf_payload = parse_programdata(pd_raw)
        onchain_sha = hashlib.sha256(elf_payload).hexdigest()
        trailing_zeros = len(elf_payload) - len(elf_payload.rstrip(b"\x00"))
        report["onchain"] = {
            "program_id": args.program_id,
            "programdata": pd_pubkey,
            "deploy_slot": deploy_slot,
            "upgrade_authority": upgrade_auth,
            "immutable": upgrade_auth is None,
            "programdata_bytes": len(pd_raw),
            "elf_payload_bytes": len(elf_payload),
            "trailing_zero_bytes": trailing_zeros,
            "sha256_including_padding": onchain_sha,
            "e_flags": check_sbpf_version(elf_payload),
            "rent_lamports_locked": prog_lamports + pd_lamports,
            "rent_sol_locked": round((prog_lamports + pd_lamports) / 1e9, 9),
        }
        if args.require_immutable and upgrade_auth is not None:
            report["ok"] = False
            report["errors"].append(f"upgrade_authority is NOT None: {upgrade_auth}")
        if args.expect_mutable and upgrade_auth is None:
            report["ok"] = False
            report["errors"].append("upgrade_authority is already None")

    expected = args.expected_sha256.lower() if args.expected_sha256 else None
    if expected and local_sha and local_sha != expected:
        report["ok"] = False
        report["errors"].append(f"local SHA-256 mismatch: {local_sha} != {expected}")
    if expected and onchain_sha and onchain_sha != expected:
        report["ok"] = False
        report["errors"].append(f"onchain SHA-256 mismatch: {onchain_sha} != {expected}")
    if local_sha and onchain_sha and local_sha != onchain_sha:
        report["ok"] = False
        report["errors"].append(f"local vs onchain SHA-256 mismatch: {local_sha} != {onchain_sha}")

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        for k in ("local_elf", "onchain"):
            if k in report:
                print(f"[{k}]")
                for fk, fv in report[k].items():
                    print(f"  {fk}: {fv}")
        if report["errors"]:
            for e in report["errors"]:
                print(f"FAIL: {e}", file=sys.stderr)
        else:
            print("PASS: all checks succeeded")
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
