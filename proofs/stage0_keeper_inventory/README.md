# Stage 0: Keeper Inventory Anti-Deadlock and Zero-Ping-Pong

Model proof bundle for `leanclient.app` (`lean-4.36.0-kit-0.2.0`, Lean `4.36.0` commit `611c117bfaf7`, `Std` only, zero Mathlib).

## Scope
Ported from `staccDOTsol/torosol` (`5d3427b5b04d4ba6481acc3fb158bb1d4b20c54b`, `formal/ToroFormal/KeeperInventory.lean`).
Covers 22 unique Lean theorems proving anti-deadlock, simultaneous disjointness, and post-transition zero-ping-pong between SOL-inventory replenish and Tier-1A compact-ask restock across both normal and `compactEmergency` modes.

Includes the honest defense-in-depth counterexample `wallet_only_uncoupled_overlap_counterexample`, showing that without the `estMuletaSolAvailLam` coupling invariant, `walletOnlyRelief` can overlap Tier-1A restock.

## Honest Omissions
- **Model proof only**: models the pure TypeScript inventory policy over `Nat`. Does not prove Rust or sBPF bytecode equivalence, RPC freshness, transaction inclusion, or LRU ordering in the live daemon.
- `program` in `bounty.json` is `null` until ToroSOL v2 is deployed, hash-verified, and frozen (`upgrade_authority = null`).
