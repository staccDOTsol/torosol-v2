# ToroSOL v2 Staged Rollout Roadmap

All on-chain deployments and authority burns remain **paused** pending explicit user confirmation and dedicated deploy wallet funding (`331n` holds only `0.0593 SOL`; never close legacy `62sN5ruW`).

## Stage 0: Core ToroSOL v2 + Model Proofs + Staging UI

- **Program (`program/`)**: Compact immutable core ELF (`target <= 250 KB`, `~0.40 to 0.65 SOL` rent vs `~1.97 SOL` monolith `62sN5ruW`), fresh `declare_id!`, zero `toroWtvp`/`62c8`/`blender` refs, PDA-only T22 `transferFeeConfigAuthority` and `withdrawWithheldAuthority`, hard fee ceiling, deterministic slot-time ratchet/decay levers preserved, `0%` deposit fee, `solWithdrawAuthority = None`.
- **Verification**: Reproducible Docker sBPF build, live ProgramData SHA-256 check (including trailing padding) **before** irreversible upgrade-authority burn (`upgrade_authority = None`).
- **Lean Client (`proofs/`)**: Free model proofs (`0 SOL`, `2` off-chain `signMessage` sigs per claim) ported from `ToroFormal` (`102` theorems, `leanprover/lean4:v4.36.0`). Explicitly labeled model proofs (never bytecode equivalence).
- **UI/Docs (`ui-docs/`)**: Single-CTA `Mint / Redeem` staging app, live RPC NAV/reserve reader (`offline` fallback), `audits: 0`, `Lean Client: staged/pending`, `DISCLOSURES.md`, `llms.txt`, and honest `defillama-adapter/index.js`.
- **Keeper (`keeper-ops/`)**: Permissionless dry-run-default cranker with RPC slot-lag guard and `upgrade_authority == null` preflight check.
- **Exit gate**: `tsc --noEmit`, `vite build`, unit tests, verifier PASS, reproducible build SHA-256 match, explicit user approval to broadcast Stage 0 deploys.

## Stage 1: `cascades.md` Lean Client Proof Package

- **Source**: Adapt `staccDOTsol/cascades-lean` (`v2-upgrade` `ebba30b6`; `6608/6608` green `v4.36.0` build log `6bc859e2` = `92` theorems, `mathlib`-dependent).
- **Packaging**: Because hosted `lean-4.36.0-kit-0.2.0` has NO `mathlib`, extract dependency-free `Std` (`Nat`/`Int`/exact rationals) standalone Lean `4.36.0` `Bounty.lean` + `bounty.json` bundles and link full `mathlib` replay via `verify.repo`/`commit`.
- **Scope**: Proves `P`, `V`, `T`, `B`, fixed-mean UP, fixed-spread DOWN, literal-addition gate, unequal-family `T`, and net-ledger conservation as model theorems (`0 SOL`, `2` sigs per claim).
- **Optional follow-on**: Target `source`/`bytecode` claims against the frozen compact Stage 0 ELF.

## Stage 2: Multifamily Longtail Wrapper Factory

- **Scope**: Deployable only after Stage 0 and Stage 1 PASS + explicit user sign-off. Supports `M >= 2` families with unequal asset counts `m_a` (`N = sum m_a`, `P = N(N-1)/2` pools).
- **Starting base**: Reuse `torosol-next/all` (`65_nxn_mesh_seeder.ts`, `67_deepen_nxn_mesh.ts`, `5d3427b` LRU walker). Note: `kash-longtail-stack` contains only a timeout script.
- **Pre-launch gate**: Enforce literal-addition test `G(v) > S_M*(2mM+m-1)/(M*(mM-1))` in both `ui-docs/` and `keeper-ops/longtail_gate.ts`, warning before funding when a candidate family sits near the median shock.
- **Venue routing**: Stay 100% native Token-2022 directly on Orca CLMM, Raydium CPMM, Meteora DAMM v2 (`TransferFeeConfig` permissionless; `TransferHook` CPI gap noted), and Lean AMM v2. Keep only Lean Client Fair Launch `entrypointCpmm`/`entrypointDamm`/`entrypointDlmm` raise mints marked classic SPL only (`Quote.lean` `native=false`).
- **Side-pool transparency (`Kingmakers.md`, gist `d188f1d24a0265c2ed533347cbcae47a`)**: Track `>=50%` and `79 to 99%` fee-tier side-pool additions and wallet clustering strictly read-only alongside `cascades.md` receipts.
- **Capital discipline**: Start small (`M=2, n=1` = `6` pools, or `M=2, n=2` = `15` pools) and expand only when external volume clears fixed pool rent (`~0.025 SOL` est. per Orca pool + LP seed).
