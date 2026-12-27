#!/usr/bin/env python3
"""Deterministic leanclient.app packager, schema validator, and replay runner.

Enforces exact `leanclient.app` `/proof-assets/app.js` rules:
- statement.tar.gz regex: `^(Bounty(\\/[A-Za-z0-9_]+)*\\.lean|program\\.so|README\\.md|bounty\\.json)$`
- solution.tar.gz regex: `^Solution(\\/[A-Za-z0-9_]+)*\\.lean$`
- bounty.json exact keys: version, env, cluster, program, verify, campaign
- tar rules: regular files only, sorted UTF-8 paths, zero symlinks/hardlinks,
  mtime=0, uid=0, gid=0, gzip mtime=0, max 5 MiB statement / 10 MiB solution.
- statement_hash = sha256(concat("<sha256_hex>  <path>\\n" for sorted path))
"""
from __future__ import annotations

import gzip
import hashlib
import io
import json
import re
import shutil
import sys
import tarfile
from pathlib import Path

import replay

STATEMENT_RE = re.compile(r"^(Bounty(\/[A-Za-z0-9_]+)*\.lean|program\.so|README\.md|bounty\.json)$")
SOLUTION_RE = re.compile(r"^Solution(\/[A-Za-z0-9_]+)*\.lean$")
BOUNTY_KEYS = {"version", "env", "cluster", "program", "verify", "campaign"}
MAX_STMT_GZ = 5 * 1024 * 1024
MAX_SOL_GZ = 10 * 1024 * 1024
MAX_UNPACKED = 50 * 1024 * 1024
MAX_ENTRIES = 500
MIN_FREE_GIB = 106

ENV_NAME = "lean-4.36.0-kit-0.2.0"
ENV_HASH = "2b3627611d0984189b16cce3d4f8d73b5dab4292b07a54ca729686cb32330c85"
CHECKER_KEY = "9k2DGopvP37JuN5BEhZgzR6j19QH2xPW8ENJi1LPLiRC"
RECEIPT_KEY = "7AQD1iiPw8JeoWAkqhmDWcbfoSUHcHKuqByfYVVjw1pu"

BUNDLE_META = {
    "stage0_fee_math_and_nav": {
        "stage": "0",
        "title": "ToroSOL v2 Epoch Fee Math, 60/40 NAV Monotonicity, and T22 Conservation",
        "unique_theorems": 48,
        "domain_theorems": 31,
        "helper_theorems": 17,
        "source_note": "staccDOTsol/torosol 5d3427b5 formal/ToroFormal/{RatHelpers,EpochFeeMath,T22Flywheel}.lean",
        "omissions": [
            "Model proof only: does not prove Rust source or sBPF bytecode equivalence.",
            "Does not model Solana CPI runtime, rent accounts, or signature checks.",
            "BlenderInterop.lean (8 theorems for closed blender_* programs) stripped.",
        ],
    },
    "stage0_clmm_and_sanctum": {
        "stage": "0",
        "title": "ToroSOL v2 CLMM Concentration, Deadzone Safety, and Sanctum / Red-Team Bounds",
        "unique_theorems": 24,
        "domain_theorems": 24,
        "helper_theorems": 0,
        "source_note": "staccDOTsol/torosol 5d3427b5 formal/ToroFormal/{ClmmAndDeadzone,SanctumAndRedTeam}.lean",
        "omissions": [
            "Model proof only: does not prove Rust source or sBPF bytecode equivalence.",
            "Does not model live Orca tick-array rounding or StakePool stake-account exit depth.",
            "Local Solution/RatHelpers.lean copy is excluded from unique theorem total (counted in stage0_fee_math_and_nav).",
        ],
    },
    "stage0_keeper_inventory": {
        "stage": "0",
        "title": "ToroSOL v2 Keeper Inventory Anti-Deadlock and Zero-Ping-Pong",
        "unique_theorems": 22,
        "domain_theorems": 22,
        "helper_theorems": 0,
        "source_note": "staccDOTsol/torosol 5d3427b5 formal/ToroFormal/KeeperInventory.lean",
        "omissions": [
            "Model proof only: models pure inventory policy over Nat.",
            "Does not model RPC staleness, tx inclusion, LRU scheduling, or sBPF bytecode.",
            "Includes explicit uncoupled walletOnlyRelief overlap counterexample.",
        ],
    },
    "stage0_slot_ref_and_fee_levers": {
        "stage": "0",
        "title": "ToroSOL v2 SlotReferenceFee Ratchet/Decay, Fee-Lever Ceilings, and Orca PDA Config",
        "unique_theorems": 20,
        "domain_theorems": 20,
        "helper_theorems": 0,
        "source_note": "staccDOTsol/toro-protocol 5bd3acb9 crates/toro-common/src/{slot_reference_fee,fee_lever}.rs + Orca config PDA bounds",
        "omissions": [
            "Model proof only: does not prove Rust source or sBPF bytecode equivalence.",
            "Does not model Solana PDA signer derivation or TwapRingBuffer cumulative timestamp wrap-around.",
            "Does not model external Token-2022 or Orca Whirlpool program invocation.",
        ],
    },
    "stage0_extremes_and_capacity": {
        "stage": "0",
        "title": "ToroSOL v2 Arithmetic, Orca Dynamic-Fee, Sovereign-State, Mint-Capacity Extremes, and Inductive Traces",
        "unique_theorems": 24,
        "domain_theorems": 24,
        "helper_theorems": 0,
        "source_note": "ToroSOL v2 boundary & recursive trace specs (#760/#761/#763/#767): u64/u128 max, 0..60_000 Orca fee_rate, 0..2_500 protocol rate, mint_capacity=0/1/u64::MAX, arbitrary-length call traces",
        "omissions": [
            "Model proof only: does not prove Rust source or sBPF bytecode equivalence.",
            "Does not model BPF stack/compute limits or external Orca/T22 CPI runtime behavior.",
        ],
    },
    "stage1_cascades_model": {
        "stage": "1",
        "title": "Multifamily Complete-Graph Cascade Model (cascades.md, Std-Only Core)",
        "unique_theorems": 25,
        "domain_theorems": 25,
        "helper_theorems": 0,
        "source_note": "cascades.md gist 6979b7e4 + staccDOTsol/cascades-lean ebba30b6 (Mathlib companion)",
        "omissions": [
            "Model proof only: does not prove Rust/sBPF bytecode equivalence or global arb optimality.",
            "Gross burn yield is NOT consolidated net profit (backing, external drift, LVR, gas, and return cycle must enter net ledger).",
            "First-order B = B1 + O(f^2) is asymptotic, not a numeric error guarantee at f = 1e-6.",
            "Real-analysis Filter.Tendsto, HasSum, Real.sqrt, and IsBigO proofs stay in external Mathlib repo cascades-lean (ebba30b6).",
        ],
    },
}


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def validate_bounty_json(obj: dict, path: Path) -> None:
    keys = set(obj.keys())
    if keys != BOUNTY_KEYS:
        raise RuntimeError(f"{path}: keys {sorted(keys)} != {sorted(BOUNTY_KEYS)}")
    if obj["version"] != 1 or not isinstance(obj["version"], int) or isinstance(obj["version"], bool):
        raise RuntimeError(f"{path}: version must be integer 1")
    if not isinstance(obj["env"], str) or not obj["env"]:
        raise RuntimeError(f"{path}: env must be non-empty string")
    if obj["cluster"] not in ("mainnet-beta", "devnet"):
        raise RuntimeError(f"{path}: invalid cluster {obj['cluster']}")
    if obj["program"] is not None and not isinstance(obj["program"], str):
        raise RuntimeError(f"{path}: program must be string or null")
    if obj["verify"] is not None:
        v = obj["verify"]
        if not isinstance(v, dict) or set(v.keys()) != {"repo", "commit"}:
            raise RuntimeError(f"{path}: verify must be {{repo, commit}} or null")
        if not re.fullmatch(r"[0-9a-f]{40}", v["commit"]):
            raise RuntimeError(f"{path}: verify.commit must be 40-hex SHA")
    if obj["campaign"] is not None and not isinstance(obj["campaign"], str):
        raise RuntimeError(f"{path}: campaign must be string or null")


def build_tar_gz(bundle_dir: Path, files: list[str], out_path: Path, max_gz: int) -> tuple[str, int, int]:
    files_sorted = sorted(files)
    if len(files_sorted) > MAX_ENTRIES:
        raise RuntimeError(f"{bundle_dir.name}: too many entries ({len(files_sorted)})")
    unpacked = 0
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w", format=tarfile.USTAR_FORMAT) as tf:
        for rel in files_sorted:
            p = bundle_dir / rel
            if p.is_symlink() or not p.is_file():
                raise RuntimeError(f"{bundle_dir.name}: disallowed non-regular file {rel}")
            data = p.read_bytes()
            unpacked += len(data)
            info = tarfile.TarInfo(name=rel)
            info.size = len(data)
            info.mode = 0o644
            info.uid = 0
            info.gid = 0
            info.uname = ""
            info.gname = ""
            info.mtime = 0
            tf.addfile(info, io.BytesIO(data))
    if unpacked > MAX_UNPACKED:
        raise RuntimeError(f"{bundle_dir.name}: unpacked exceeds 50 MiB")
    gz_buf = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=gz_buf, mtime=0) as gz:
        gz.write(buf.getvalue())
    gz_bytes = gz_buf.getvalue()
    if len(gz_bytes) > max_gz:
        raise RuntimeError(f"{bundle_dir.name}: gzip exceeds limit ({len(gz_bytes)})")
    out_path.write_bytes(gz_bytes)
    return sha256_bytes(gz_bytes), len(gz_bytes), unpacked


def compute_statement_manifest(bundle_dir: Path, files: list[str]) -> tuple[str, str]:
    lines = []
    for rel in sorted(files):
        digest = sha256_bytes((bundle_dir / rel).read_bytes())
        lines.append(f"{digest}  {rel}\n")
    manifest_text = "".join(lines)
    return sha256_bytes(manifest_text.encode("utf-8")), manifest_text


def package_one(bundle_dir: Path, lean_bin: str) -> dict:
    name = bundle_dir.name
    meta = BUNDLE_META[name]
    bounty_path = bundle_dir / "bounty.json"
    bounty_obj = json.loads(bounty_path.read_text(encoding="utf-8"))
    validate_bounty_json(bounty_obj, bounty_path)

    stmt_files: list[str] = []
    sol_files: list[str] = []
    for p in sorted(bundle_dir.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(bundle_dir).as_posix()
        if rel in ("manifest.json", "statement.tar.gz", "solution.tar.gz", "receipt.json", "preflight_receipt.json"):
            continue
        if STATEMENT_RE.match(rel):
            stmt_files.append(rel)
        elif SOLUTION_RE.match(rel):
            sol_files.append(rel)
        else:
            raise RuntimeError(f"{name}: unexpected file {rel} (not allowed in either tarball)")

    for req in ("Bounty.lean", "Bounty/Sanity.lean", "README.md", "bounty.json"):
        if req not in stmt_files:
            raise RuntimeError(f"{name}: missing required statement file {req}")
    if "Solution.lean" not in sol_files:
        raise RuntimeError(f"{name}: missing required Solution.lean")

    rep = replay.replay_bundle(bundle_dir, lean_bin)

    stmt_hash, stmt_manifest = compute_statement_manifest(bundle_dir, stmt_files)
    stmt_gz_sha, stmt_gz_bytes, stmt_raw_bytes = build_tar_gz(
        bundle_dir, stmt_files, bundle_dir / "statement.tar.gz", MAX_STMT_GZ
    )
    sol_gz_sha, sol_gz_bytes, sol_raw_bytes = build_tar_gz(
        bundle_dir, sol_files, bundle_dir / "solution.tar.gz", MAX_SOL_GZ
    )

    cluster = bounty_obj["cluster"]
    prog_str = bounty_obj["program"] if bounty_obj["program"] is not None else "<PROGRAM_ID_AFTER_FREEZE>"
    sign_msg_1 = (
        f"Lean Proof Market ({cluster})\n"
        "I am uploading this statement package for the checker's preflight.\n"
        f"statement: {stmt_hash}\n"
    )
    sign_msg_2 = (
        f"Lean Proofs ({cluster})\n"
        "Publish this proof for free. No transaction or reward.\n"
        f"program: {prog_str}\n"
        f"statement: {stmt_hash}\n"
        f"archive: {sol_gz_sha}\n"
    )

    manifest = {
        "schema": "torosol-v2-leanclient-bundle-manifest/v1",
        "note": "Local metadata only. Excluded from statement.tar.gz because leanclient.app accepts only Bounty*.lean, program.so, README.md, bounty.json.",
        "bundle": name,
        "stage": meta["stage"],
        "title": meta["title"],
        "proof_kind": "model_proof_only",
        "cost_sol": 0,
        "signatures_required": 2,
        "env": ENV_NAME,
        "env_hash": ENV_HASH,
        "checker_key": CHECKER_KEY,
        "receipt_key": RECEIPT_KEY,
        "lean_version": replay.check_lean_version(lean_bin),
        "bounty_json": bounty_obj,
        "theorem_counts": {
            "unique_total": meta["unique_theorems"],
            "domain_in_target": meta["domain_theorems"],
            "helper_lemmas": meta["helper_theorems"],
        },
        "source_note": meta["source_note"],
        "statement_files": sorted(stmt_files),
        "solution_files": sorted(sol_files),
        "statement_hash": stmt_hash,
        "statement_manifest_sha256_lines": stmt_manifest,
        "statement_archive_sha256": stmt_gz_sha,
        "statement_archive_bytes": stmt_gz_bytes,
        "statement_unpacked_bytes": stmt_raw_bytes,
        "solution_archive_sha256": sol_gz_sha,
        "solution_archive_bytes": sol_gz_bytes,
        "solution_unpacked_bytes": sol_raw_bytes,
        "sign_message_1_utf8": sign_msg_1,
        "sign_message_2_utf8_template": sign_msg_2,
        "proof_id_formula": "sha256(sign_message_2_utf8 + prover_base58)",
        "replay_status": rep["status"],
        "warning_as_error": rep["warning_as_error"],
        "forbidden_hits": rep["forbidden_hits"],
        "axioms": rep["axioms"],
        "print_axioms_output": rep["raw_print_axioms"],
        "omissions": meta["omissions"],
    }
    (bundle_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


def main() -> int:
    here = Path(__file__).resolve().parent
    free_gib = shutil.disk_usage(here).free / (1024 ** 3)
    if free_gib < MIN_FREE_GIB:
        raise RuntimeError(f"Free disk {free_gib:.1f} GiB < floor {MIN_FREE_GIB} GiB")

    lean_bin = replay.find_lean_bin(None)
    ver = replay.check_lean_version(lean_bin)

    manifests = []
    for name in sorted(BUNDLE_META.keys()):
        bdir = here / name
        m = package_one(bdir, lean_bin)
        manifests.append(m)
        print(
            f"PACKAGED {name}: theorems={m['theorem_counts']['unique_total']} "
            f"stmt={m['statement_hash'][:12]} sol={m['solution_archive_sha256'][:12]} "
            f"gz=({m['statement_archive_bytes']}B,{m['solution_archive_bytes']}B)"
        )

    summary = {
        "lean_version": ver,
        "free_gib": round(free_gib, 2),
        "env": ENV_NAME,
        "env_hash": ENV_HASH,
        "bundles_count": len(manifests),
        "total_unique_theorems": sum(m["theorem_counts"]["unique_total"] for m in manifests),
        "stage0_unique_theorems": sum(
            m["theorem_counts"]["unique_total"] for m in manifests if m["stage"] == "0"
        ),
        "stage1_unique_theorems": sum(
            m["theorem_counts"]["unique_total"] for m in manifests if m["stage"] == "1"
        ),
        "bundles": [
            {
                "bundle": m["bundle"],
                "stage": m["stage"],
                "unique_theorems": m["theorem_counts"]["unique_total"],
                "domain_in_target": m["theorem_counts"]["domain_in_target"],
                "helper_lemmas": m["theorem_counts"]["helper_lemmas"],
                "statement_hash": m["statement_hash"],
                "statement_archive_sha256": m["statement_archive_sha256"],
                "solution_archive_sha256": m["solution_archive_sha256"],
                "axioms": m["axioms"],
            }
            for m in manifests
        ],
    }
    (here / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(
        f"TOTAL: {summary['bundles_count']} bundles, "
        f"{summary['total_unique_theorems']} unique theorems "
        f"(stage0={summary['stage0_unique_theorems']}, stage1={summary['stage1_unique_theorems']})"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
