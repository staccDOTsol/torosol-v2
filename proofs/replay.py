#!/usr/bin/env python3
"""Replay and audit Lean 4.36.0 proof bundles matching leanclient.app contract.

Checks:
1. Host `lean --version` matches Lean `4.36.0` commit `611c117bfaf7`.
2. Zero forbidden keywords/tactics (`sorry`, `admit`, `axiom`, `native_decide`,
   `bv_decide`, `unsafe`, `implemented_by`, `extern`, `Lean.ofReduceBool`,
   `Lean.trustCompiler`) in any `.lean` file in the bundle.
3. Compiles `Bounty/*.lean`, `Bounty.lean`, `Bounty/Sanity.lean`,
   `Solution/*.lean`, `Solution.lean` in an isolated temp directory with
   `-DwarningAsError=true` (zero Lake / zero Mathlib / Std only).
4. Compiles `Check.lean` asserting `example : Bounty.Target := Solution.target`
   and inspects `#print axioms` output for `Solution.target`,
   `Bounty.Sanity.satisfiable`, and `Bounty.Sanity.discriminates` so every
   axiom is a subset of `{"propext", "Classical.choice", "Quot.sound"}`.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ALLOWED_AXIOMS = {"propext", "Classical.choice", "Quot.sound"}
DEFAULT_LEAN = Path.home() / ".elan/toolchains/leanprover--lean4---v4.36.0/bin/lean"

FORBIDDEN_PATTERNS = [
    (r"\bsorry\b", "sorry"),
    (r"\badmit\b", "admit"),
    (r"\bnative_decide\b", "native_decide"),
    (r"\bbv_decide\b", "bv_decide"),
    (r"\baxiom\s+", "custom axiom"),
    (r"\bunsafe\s+", "unsafe"),
    (r"\bpartial\s+def\b", "partial def"),
    (r"\bimplemented_by\b", "implemented_by"),
    (r"\bextern\b", "extern"),
    (r"\bLean\.ofReduceBool\b", "ofReduceBool"),
    (r"\bLean\.trustCompiler\b", "trustCompiler"),
]


def strip_lean_comments(src: str) -> str:
    """Remove nested `/- ... -/` block comments and `--` line comments."""
    out: list[str] = []
    i = 0
    n = len(src)
    depth = 0
    while i < n:
        if src[i : i + 2] == "/-":
            depth += 1
            i += 2
        elif depth > 0 and src[i : i + 2] == "-/":
            depth -= 1
            i += 2
        elif depth == 0 and src[i : i + 2] == "--":
            while i < n and src[i] != "\n":
                i += 1
        elif depth == 0:
            out.append(src[i])
            i += 1
        else:
            i += 1
    return "".join(out)


def find_lean_bin(override: str | None) -> str:
    if override:
        return override
    env_bin = os.environ.get("LEAN_BIN")
    if env_bin:
        return env_bin
    if DEFAULT_LEAN.exists():
        return str(DEFAULT_LEAN)
    found = shutil.which("lean")
    if found:
        return found
    raise FileNotFoundError("Lean 4.36.0 binary not found")


def check_lean_version(lean_bin: str) -> str:
    res = subprocess.run([lean_bin, "--version"], capture_output=True, text=True, check=True)
    ver = res.stdout.strip()
    if "version 4.36.0," not in ver or "611c117bfaf7" not in ver:
        raise RuntimeError(f"Expected Lean 4.36.0 commit 611c117bfaf7, got: {ver}")
    return ver


def scan_forbidden(bundle_dir: Path) -> list[str]:
    hits: list[str] = []
    for lean_file in sorted(bundle_dir.rglob("*.lean")):
        raw = lean_file.read_text(encoding="utf-8")
        code = strip_lean_comments(raw)
        for pat, label in FORBIDDEN_PATTERNS:
            if re.search(pat, code):
                rel = lean_file.relative_to(bundle_dir)
                hits.append(f"{rel}: forbidden {label}")
    return hits


def module_order(files: list[Path], root_dir: Path) -> list[Path]:
    """Topological compile order based on local `import` lines."""
    mod_to_path: dict[str, Path] = {}
    deps: dict[str, list[str]] = {}
    for f in files:
        rel = f.relative_to(root_dir).with_suffix("")
        mod = ".".join(rel.parts)
        mod_to_path[mod] = f
    for mod, f in mod_to_path.items():
        text = strip_lean_comments(f.read_text(encoding="utf-8"))
        found: list[str] = []
        for m in re.finditer(r"^\s*import\s+([A-Za-z0-9_.]+)", text, re.MULTILINE):
            imp = m.group(1)
            if imp in mod_to_path:
                found.append(imp)
        deps[mod] = found

    ordered: list[Path] = []
    visited: set[str] = set()
    visiting: set[str] = set()

    def dfs(m: str) -> None:
        if m in visited:
            return
        if m in visiting:
            raise RuntimeError(f"Cyclic import involving {m}")
        visiting.add(m)
        for d in sorted(deps[m]):
            dfs(d)
        visiting.remove(m)
        visited.add(m)
        ordered.append(mod_to_path[m])

    for m in sorted(mod_to_path):
        dfs(m)
    return ordered


def parse_axioms(stdout: str) -> dict[str, list[str]]:
    axioms: dict[str, list[str]] = {}
    for line in stdout.splitlines():
        m = re.match(r"^'([^']+)' depends on axioms: \[([^\]]*)\]$", line.strip())
        if m:
            name = m.group(1)
            items = [x.strip() for x in m.group(2).split(",") if x.strip()]
            axioms[name] = items
            continue
        m2 = re.match(r"^'([^']+)' does not depend on any axioms$", line.strip())
        if m2:
            axioms[m2.group(1)] = []
    return axioms


def replay_bundle(bundle_dir: Path, lean_bin: str) -> dict:
    bundle_dir = bundle_dir.resolve()
    forbidden = scan_forbidden(bundle_dir)
    if forbidden:
        raise RuntimeError("Forbidden patterns found:\n" + "\n".join(forbidden))

    lean_files = sorted(
        p for p in bundle_dir.rglob("*.lean")
        if p.relative_to(bundle_dir).parts[0] in ("Bounty.lean", "Bounty", "Solution.lean", "Solution")
    )
    ordered = module_order(lean_files, bundle_dir)

    with tempfile.TemporaryDirectory(prefix="torosol_lean_replay_") as tmp:
        build_dir = Path(tmp) / "build"
        build_dir.mkdir()
        env = os.environ.copy()
        env["LEAN_PATH"] = str(build_dir)

        for src in ordered:
            rel = src.relative_to(bundle_dir)
            out_olean = build_dir / rel.with_suffix(".olean")
            out_olean.parent.mkdir(parents=True, exist_ok=True)
            cmd = [lean_bin, "-DwarningAsError=true", str(src), "-o", str(out_olean)]
            res = subprocess.run(cmd, env=env, cwd=str(bundle_dir), capture_output=True, text=True)
            if res.returncode != 0:
                raise RuntimeError(
                    f"Compile failed for {bundle_dir.name}/{rel}:\n{res.stdout}\n{res.stderr}"
                )

        check_src = Path(tmp) / "Check.lean"
        check_src.write_text(
            "import Bounty\n"
            "import Bounty.Sanity\n"
            "import Solution\n"
            "example : Bounty.Target := Solution.target\n"
            "#print axioms Solution.target\n"
            "#print axioms Bounty.Sanity.satisfiable\n"
            "#print axioms Bounty.Sanity.discriminates\n",
            encoding="utf-8",
        )
        res = subprocess.run(
            [lean_bin, "-DwarningAsError=true", str(check_src)],
            env=env,
            cwd=str(bundle_dir),
            capture_output=True,
            text=True,
        )
        if res.returncode != 0:
            raise RuntimeError(
                f"Check.lean failed for {bundle_dir.name}:\n{res.stdout}\n{res.stderr}"
            )

        axioms = parse_axioms(res.stdout)
        required = ["Solution.target", "Bounty.Sanity.satisfiable", "Bounty.Sanity.discriminates"]
        for name in required:
            if name not in axioms:
                raise RuntimeError(f"Missing #print axioms line for {name} in {bundle_dir.name}")
            extra = set(axioms[name]) - ALLOWED_AXIOMS
            if extra:
                raise RuntimeError(f"Disallowed axioms for {name}: {sorted(extra)}")

        return {
            "bundle": bundle_dir.name,
            "status": "ok",
            "warning_as_error": True,
            "files_compiled": [str(p.relative_to(bundle_dir)) for p in ordered],
            "axioms": axioms,
            "raw_print_axioms": res.stdout.strip(),
            "forbidden_hits": 0,
        }


def main() -> int:
    ap = argparse.ArgumentParser(description="Replay Lean 4.36.0 proof bundles")
    ap.add_argument("bundles", nargs="*", help="Bundle directories (defaults to all stage* dirs)")
    ap.add_argument("--lean", default=None, help="Path to Lean 4.36.0 binary")
    ap.add_argument("--json-out", default=None, help="Optional JSON output path")
    args = ap.parse_args()

    lean_bin = find_lean_bin(args.lean)
    ver = check_lean_version(lean_bin)
    here = Path(__file__).resolve().parent
    if args.bundles:
        targets = []
        for b in args.bundles:
            pb = Path(b)
            targets.append(pb if pb.exists() else here / b)
    else:
        targets = sorted(p for p in here.iterdir() if p.is_dir() and p.name.startswith("stage"))

    results = []
    for t in targets:
        r = replay_bundle(t, lean_bin)
        results.append(r)
        print(f"OK {r['bundle']}: {len(r['files_compiled'])} files")
        for line in r["raw_print_axioms"].splitlines():
            print(f"  {line}")

    payload = {"lean_version": ver, "results": results}
    if args.json_out:
        Path(args.json_out).write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
