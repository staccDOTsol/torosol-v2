# ToroSOL v2 Disclosures

Status: **Stage 0 mainnet deployed and frozen immutable (`54LiNvF98vqGxZvwsMtLiHrioJa779hWidbfWUBYaGNC`, `upgrade_authority = None`). Unaudited.**

## 0. Live Mainnet v2 Program (`toro-core-v2`)

- **Program ID**: `54LiNvF98vqGxZvwsMtLiHrioJa779hWidbfWUBYaGNC` (deploy slot `486,484,904`, `239,568 B` `sbpfv3`).
- **ProgramData**: `7t9mpBDZzRxxXZaNLspx4GiV7CLz1evkghZuv6WF8iXz` (`239,613 B`, verified SHA-256 `9292607c62b39a2fc07fbe75d837bf4b68f1f9a4a799bec519b7ed114de10e2b`).
- **ProtocolConfig PDA**: `uoojwu895TJZG9TM66ZULtMHzhGuQ5ni1HziRHZtQgb` (`60/40` burn/POL, `0%` default deposit fee, `MostAggro AutoTwap`).
- **Orca `WhirlpoolsConfig` Handover**: `5gBdTqeTTZQ6TfjZPbugptaJay5sWgy5d6ywNs8da775` (`fee_authority` and `collect_protocol_fees_authority` = `v2-orca-auth` PDA `FaG3kgmDuFLGdkXbyckjRsPkiyGfxu93y2GCq8BqrbGH`; sink PDA `E8CXZDXN9V9ReEty29fySTZdco2wckzpc6jUnXRc9Crm`).
- **Upgrade Authority**: **`None` (irreversibly frozen immutable)**; freeze tx `Ue2j6jpU8Kgjtbyan2t4m4AVsVLzSZbSWB1wwA2Esgqf3jBQy7iWYLLR735jpkW8XMuZSnqkWUKv82aPXNA1efE`.
- **Lean Client**: `https://leanclient.app/p/54LiNvF98vqGxZvwsMtLiHrioJa779hWidbfWUBYaGNC/mainnet-beta` (`frozen=frozen`, `chain_match=match`; first accepted proof `3f93878562ef593e884743a3c02a82795b7fd1fe2a9d8580846f59a87d9671aa`; remaining bundles uploading).
- **Active Mint/Redeem Pool Note**: Live Mint/Redeem targets active v1 StakePool `3X1zrKG6...` / `Gmd2K22W...` (`0.02%` live deposit fee) while v2 `54LiNv...` pools seed (`0%` v2 deposit fee).

## 1. Audit and Proof Honesty (Model vs Bytecode)

- **Smart contract audits**: **`0`**. Treat every contract and keeper as experimental unaudited software.
- **Lean Client (`leanclient.app`) status**: **`staged/pending`** (`0 SOL`, `2` off-chain `signMessage` signatures per claim once the v2 ELF hash is finalized).
- **Model proofs are NOT bytecode equivalence**: The `102` `ToroFormal` theorems and `cascades-lean` (`6608`-job `v4.36.0` build log `6bc859e2` covering `92` theorems; `v2-upgrade` `ebba30b6` repo expansion) prove properties of mathematical/rational models (`leanprover/lean4:v4.36.0`). Hosted `lean-4.36.0-kit-0.2.0` has no Mathlib, so Stage 1 Lean Client bundles extract dependency-free `Std` rational/integer proofs. They do **not** prove equivalence to compiled sBPF bytecode (`program.so`) unless and until dedicated `source` or `bytecode` claims are submitted, verified, and green on `leanclient.app`.

## 2. Legacy Programs and Closed-Program Warnings

- **Legacy `toroSOL` v1 mint**: `Gmd2K22WVRjhMH7eFfAWNa2y782zKSgHcgd8Gd457Mzt` (Sanctum StakePool `3X1zrKG6mkWPrbKNuBckNEwUKeQkEB3FEcbSAUdzzAfp`). Live read-only telemetry shown in staging preview. Note v1 `transferFeeConfigAuthority` and `withdrawWithheldAuthority` remain operator EOA `331nEBz4i3XjyaUHVyHnpw9xBoW7D6P1qMPnUPd76Mth` (historically kept `85.5%` of cumulative v1 tolls; no hard on-chain fee ceiling).
- **Legacy `62sN5ruWpmEssLxmfwgvEPpsE9oAcUAhJgtWeDdNahHP`**: **LIVE and UNTOUCHED**. Upgradeable monolith holding 9 live coins; do not close or mutate.
- **PERMANENTLY CLOSED WARNING (`toroWtvp7DNVwSBp3RiYf3g8yydrmRUgmmvfHkwBbqG`)**: Closed on `2026-12-07` (`ProgramData = NONE`). Do **not** route deposits or swaps to `toroWtvp`. Legacy `toroUSDC` (`37.69 USDC`) and `toro2USDC` (`16.30 toroUSDC`) were stranded by closure.
- **Other closed programs (offline)**: `62c8kgj1MYxCsXqVkxBuTcdKZaBu5rwvkrH1uRpLAiHm` (closed `2026-12-08`), `doublemint_v2` (`HKiSnPXa`), and `blender_*` v1/v2 (`8gyrzc`, `9ENg28`, `55U6wi`, `HirHjxmZ`, `9ThRixp4`, `34xEGh8x`, `GWgQadxu`).

## 3. Deposit Fees, Authority Architecture, and Deterministic Ratchet/Decay

- **ToroSOL v2 deposit fee**: **`0%`** (`0 bps`) direct StakePool / vault deposit fee. (Live legacy v1 `3X1zrKG6...` measured at slot `486,472,532`, epoch `1126`: `2 bps` deposit / `22 bps` withdrawal / `0%` epoch fee; always verify live on-chain.)
- **Comparison note on reBase**: reBase uses a **disclosed `5%` web deposit fee** (`0..500 bps` depositor-selected on-chain). Do not conflate reBase's web interface fee with ToroSOL v2's `0%` deposit fee.
- **Deterministic fee levers (preserved)**: ToroSOL's transfer-fee levers are deterministic knobs derived in real time from slot time, ratcheting up with rapid use and decaying down over quiet slots (`SlotReferenceFee` and `EpochFeeMath`, T22 cap `1000 bps`, slot-ref up to `5000 bps` in `MostAggro`). ToroSOL v2 binds those levers to **immutable per-mint PDAs** (`0` discretionary EOA override) and exposes live `older` / `newer` / ceiling / break-even roundtrip readouts directly in the UI.
- **Orca dynamic fee (`AdaptiveFeeTier`)**: Pool fee rate spans `0` to `60_000` (`1_000_000` denom = `0` to `600 bps`) and protocol fee rate spans `0` to `2_500` (`10_000` denom = `0%` to `25%` of swap fee), routed via `CollectProtocolFeesV2` PDA into ToroSOL v2's immutable burn/POL split. `SetAdaptiveFeeConstants` uses unix timestamp (not slot) and resets volatility variables.
- **Withdrawals**: Instant `WithdrawSol` executes only up to liquid `ReserveStake` balance minus rent floor (`solWithdrawAuthority = None`). Larger exits require stake cooldown across epoch boundaries or DEX swaps at market price.

## 4. DEX Venue Compatibility (Classic SPL vs Token-2022)

- **Orca CLMM (`orca-so/whirlpools`)**: **Natively supports Token-2022 `TransferFeeConfig` permissionlessly** (`util/v2/token.rs:240`; primary Stage 0 and Stage 2 venue).
- **Raydium CPMM (`raydium-io/raydium-cp-swap`)**: **Natively supports Token-2022 `TransferFeeConfig` permissionlessly** (`utils/token.rs:254-359`), including `MetadataPointer` and `TokenMetadata`. Note active upstream audit for `deposit.rs:158` and `.unwrap()` edge cases.
- **Meteora DAMM v2 (`MeteoraAg/damm-v2`)**: **Natively supports Token-2022 `TransferFeeConfig` permissionlessly** (`utils/token.rs:72-156,223-260`; disabled `TransferHook` allowed, active `TransferHook` CPI extra accounts not yet attached).
- **Lean AMM v2 (`ExtendedQuote.lean`)**: Accepts Token-2022 `TransferFeeConfig` + `TransferHook` raises.
- **Lean Client Fair Launch raise mint (`Quote.lean:25-28,450-453`)**: Hardcodes `native = false` for `entrypointCpmm`, `entrypointDamm`, and `entrypointDlmm` raise mints (classic SPL only, plus disclosed `5%` launch fee on accepted raises). This restriction lives in the Lean launcher, **not** in the underlying DEXs directly.

## 5. `cascades.md` Math, Fixed-Mean vs Fixed-Spread, and Net-Ledger Caveat

- **First-order asymptotic formula**: `B = 4 * f * kappa * L * n * (n + 1) * S_M + O(f^2)`. At `f = 1e-6` this is a leading-order formula, **not** a numerical error guarantee.
- **Fixed mean vs fixed spread**: Holding mean pairwise shock `mu_M = mu` fixed yields strictly increasing gross burn yield `Y_M -> 4f*kappa*n*mu/(n+1)`. Holding outer price spread `eps` fixed yields **decreasing** gross yield (e.g., `1.600 -> 0.965` across `M = 2..16`, `n = 2`).
- **Net-ledger caveat**: Gross burn yield on pool capital (`Y_M`) is **not** consolidated net profit. It excludes separately funded backing capital, external price gains/losses, outside arbitrage/LVR extraction, ownership distribution, range exhaustion, fixed rent costs, and the full shock/return cycle. Redistributed claims are not newly created external assets.
- **Execution schedule caveat**: The restored-support complete-graph cascade is a feasible, individually profitable schedule, not a proof that global arbitrageurs necessarily select it.

## 6. Operator vs Organic Flow and Side-Pool Rig Defense (`Kingmakers.md`)

- Where no live attribution indexer is wired (Stage 0 preview), the UI displays `op/organic unverified` rather than guessing an organic ratio. Historical v1 keeper flow included declared operator arbitrage-induction trades (`03_keeper_service.ts` / `08_fleet_inducer.ts`). Past NAV growth is not a guarantee of future returns.
- **Side-Pool / Rig Detector (`Kingmakers.md`, gist `d188f1d24a0265c2ed533347cbcae47a`, paired with `cascades.md` gist `6979b7e4`)**: Empirical data replicated on `181,768` launches shows wallets adding side-pool liquidity at `79%` to `99%` fee tiers outside identical launch curves doubled graduation odds (`5.6%` to `12.0%`), with unbounded retail loss on graduated charts. ToroSOL v2 exposes this **strictly as read-only defensive telemetry** (flagging `>= 50%` and `79%` to `99%` fee-tier side-pool additions and attributing `organic LP` vs `recurring high-fee side-pool LP`), with zero wash, rigging, or dump automation.
- **Native Token-2022 stance**: ToroSOL v2 stays 100% native Token-2022 on Orca CLMM and Lean AMM v2 (no classic-SPL downgrade as primary path).
