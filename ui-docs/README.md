# ToroSOL v2 UI, Docs, and DefiLlama Adapter

Staging package for **ToroSOL v2** (`ui-docs/`). Not deployed to production `torosol.fun`.

## Contents

- `web/`: Vite + React + TypeScript staging app + Cloudflare Worker preview config (`wrangler.staging.toml`).
  - Zero-dep direct Solana RPC reader (`src/lib/rpc.ts`) decoding Sanctum `SP12tWFx` StakePool (`611 B`), `ReserveStake` (`200 B`), and Token-2022 `TransferFeeConfig` TLV bytes. Falls back explicitly to `unverified / offline` on any RPC failure (never fabricates numbers).
  - Single primary CTA `Mint / Redeem` panel (`src/components/MintRedeemPanel.tsx`) with smart defaults and compact beside-action disclosures (destination, fees, ATA rent, slippage, authority truth, `audits: 0`, Lean Client `staged/pending`). Unsigned tx builder stub strictly refuses broadcast without wallet + confirmation.
  - Deterministic slot-time ratchet/decay strip (`src/components/RatchetStrip.tsx`) preserving `SlotReferenceFee` and `EpochFeeMath` mechanics.
  - Interactive Stage 1/2 `cascades.md` Yield and Longtail Gate card (`src/components/CascadesCard.tsx`) with sliders/presets for `M`, `n`, `L`, `kappa`, `f`, fixed-mean UP vs fixed-spread DOWN toggle + dual SVG chart, unequal-family sizes, literal-addition gate (`GREEN: PASS` / `RED: FAIL`), read-only `Kingmakers.md` Side-Pool / Rig Detector pill (`organic LP` vs `recurring high-fee side-pool LP`), venue pills, and net-ledger caveat.
- `defillama-adapter/index.js`: Honest native SOL TVL adapter counting StakePool custody (and optional v2 custody vaults) minus rent floors, excluding treasury/`managerFeeAccount`, operator EOA, program rent, and external DEX LP.
- `DISCLOSURES.md`: Full honesty disclosures (model vs bytecode, `audits: 0`, legacy v1 `62sN5ruW` untouched, closed `toroWtvp` warning, direct T22 support on Orca CLMM / Raydium CPMM / Meteora DAMM v2 vs Lean Fair Launch `native=false` raise restriction, reBase disclosed 5% web deposit fee vs ToroSOL v2 0% deposit fee, `cascades.md` caveats).
- `llms.txt`: Compact machine-readable overview for agents.
- `stage-roadmap.md`: Iterative Stage 0 to Stage 1 to Stage 2 rollout plan.

## Local Commands

```bash
cd ui-docs/web
npm run typecheck
npm run build
npm test

cd ../defillama-adapter
node --check index.js
node --test test.mjs
```

## Staging Preview Safety

`web/wrangler.staging.toml` intentionally omits `torosol.fun` production routes. Do not deploy to production until Stage 0 ELF reproducibility, ProgramData SHA-256 verification, upgrade-authority burn sign-off, and Lean Client off-chain signatures are complete.
