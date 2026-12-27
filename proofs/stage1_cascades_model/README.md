# Stage 1: Multifamily Complete-Graph Cascade Model (`cascades.md`)

Pure Lean `4.36.0` `Std` model proof bundle for `leanclient.app` (`lean-4.36.0-kit-0.2.0`, commit `611c117bfaf7`, zero Mathlib).

## Why This Standalone `Std` Distillation Exists
The full `staccDOTsol/cascades-lean` repository (`v2-upgrade` commit `ebba30b6e5ec77f21c644300b7c82fd93f6a0992`, 13 modules, 198 audited theorems, `6608/6608` jobs green on Lean `v4.36.0`) imports `mathlib`. Because Lean Client's hosted checker image (`ghcr.io/lean-client/lean-proof-env:lean-4.36.0-kit-0.2.0`) bundles only `Std`, `lean-solana-kit`, and `lean-svm` (no Mathlib), this Stage 1 package distills the exact rational and natural-number algebraic core of `cascades.md` (gist `6979b7e4d1e021c2df1bff265708cebf`) into dependency-free Lean `4.36.0` `Std`.

## Scope (25 Unique Theorems in `Solution.target : Bounty.Target`)
- Complete-graph pool counts `P = Mm(Mm - 1)/2` (equal) and `P = N(N - 1)/2` (unequal).
- Triangular arbitrage profit unique maximizer `q* = D * r / 3`, residual contraction `r_{k+1} = (2/3) * r_k`, closed form `r_k = (2/3)^k * eps`, exact finite telescoping sum, and leg volume totals (`5`, `2`, `4`).
- Equal-family `V = (5m^2 - 4) * kappa * L * S`, `T = 4n(n+1) * kappa * L * S` (double direct correction), and leading burn `B_1 = 4f * kappa * L * n(n+1) * S` with quantitative `O(f^2)` remainder bound.
- Scale invariance, fixed-mean `Y_M`, exact step difference `Y_{M+1} - Y_M > 0`, exact gap to `4f * kappa * n * mu / (n + 1)`, and bounded-width realizability (`w_M = 3 * mu * (M - 1) / (M + 1) < 3 * mu`, exact `6 * sum_pair_diff = M(M-1)(M+1)`).
- Fixed outer spread decreasing yield `Y_{M+1} < Y_M`.
- Exact literal-addition yield gate: `G(v) > S_M * (2mM + m - 1) / (M * (mM - 1))`.
- Unequal family sizes `V_ab = (5*m_a*m_b - 4) * D * |u_a - u_b|` and `T_ab = (4*m_a*m_b - 2*m_a - 2*m_b) * D * |u_a - u_b|`, reducing identically to equal-family formulas.
- Exact Section 3 and Section 4 numerical tables (`M = 2, 3, 4, 8, 16`, `n = 2`) within `< 0.0005`.
- Honest net-ledger theorems: single-shock break-even iff (burn + LP swap fees minus LVR), burn-only permanent-shock impossibility (`phi = 0`, gaps `> 8f` gives strictly negative net P&L), fixed-cost activation threshold `L > C_gas / (kappa * gamma)`, and closed-system zero-sum impossibility.
- Boundary extremes: `S_M = 0` yields `V = T = B = 0` (no free burn without shock energy), `n = 0`, `n = 1`, `f = 0`, and exact equality `G(v) = thr` fails the strict literal-addition gate.

## Honest Omissions & Caveats
- **Model proof only**: does not prove Rust/sBPF bytecode equivalence or that competitive external arbitrageurs necessarily select the restored-support schedule.
- **Gross burn yield is not consolidated net profit**: backing reserves, external price moves, LVR/outside arb extraction, nonexempt legs, router hops, fixed gas, and the full shock/return cycle must enter the net ledger.
- For `f = 10^-6`, `B = B_1 + O(f^2)` is a first-order asymptotic statement, not a numerical error guarantee.
- Topological `Filter.Tendsto`, `HasSum`, `Real.sqrt`, continuous CLMM curves, and `Asymptotics.IsBigO` remain in the external Mathlib companion `staccDOTsol/cascades-lean` (`ebba30b6e5ec77f21c644300b7c82fd93f6a0992`).
- `program` in `bounty.json` is `null` until ToroSOL v2 is deployed, hash-verified, and frozen (`upgrade_authority = null`).
