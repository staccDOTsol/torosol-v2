# reBase, Lean Client, and Cascades Technical Reference Spec

Snapshot date: 2026-12-27 UTC. Sources read publicly and read-only:
`github.com/rebasedag/rebase-protocol` (`main` commit `21067e0c5433e5dcde1573f72913d26c8b1112b8`),
`https://leanclient.app` (`/proof-assets/config.js`, `/proof-assets/app.js`, `/s/config.js`, `/docs`),
`https://vault-api-production-0901df16.up.railway.app/api/config` and `/api/proofs/<id>`,
`https://rebase.ag` JS bundles,
`DefiLlama/DefiLlama-Adapters/main/projects/rebase/index.js`,
`https://api.llama.fi/protocol/rebase`,
and gists `6979b7e4d1e021c2df1bff265708cebf` (`cascades.md`, `4a8b62cc`) and `6bc859e24401e5973961f4e51ff5cbc6` (`cascades-lean-build-20261226.log`, `abcbd5e7`).

No other repo was modified. No heavy builds were run. No secrets were read. No transactions were broadcast.

## 1. Lean Client `proofs/` Submission & Signing Contract

### Key terminology correction
Lean Client's actual statement file is **`Bounty.lean`** (plus optional `Bounty/**/*.lean`, conventionally `Bounty/Sanity.lean`), **not** `Statement.lean`. The checker rejects any other path.

### Package & archive constraints (from `/proof-assets/app.js`)
| Artifact | Allowed paths regex | Size / entry limits |
| - | - | - |
| Statement package (`statement.tar.gz`) | `^(Bounty(\/[A-Za-z0-9_]+)*\.lean\|program\.so\|README\.md\|bounty\.json)$` | `5 MiB` gzip, `50 MiB` unpacked, `500` entries |
| Solution archive (`solution.tar.gz`) | `^Solution(\/[A-Za-z0-9_]+)*\.lean$` | `10 MiB` gzip, `50 MiB` unpacked, `500` entries |

Required files in statement package: `Bounty.lean`, `README.md`, `bounty.json`. Optional: `Bounty/Sanity.lean` (or other `Bounty/**/*.lean`), `program.so` (matched byte-for-byte against live mainnet ProgramData from byte 45 onward at preflight). Tar rules: regular files and allowed directories only; no symlinks, hardlinks, device nodes, or long-name entries; no absolute paths, backslashes, control chars, or `..` segments. The checker generates the lakefile and toolchain.

Required Lean definitions:
1. `Bounty.lean`: must declare `def Bounty.Target : Prop` (or `namespace Bounty ... def Target : Prop`).
2. `Bounty/Sanity.lean` (used in `reBase` proofs and checked by `replay.py`): `Bounty.Sanity.satisfiable` and `Bounty.Sanity.discriminates`.
3. `Solution.lean`: `import Bounty` and prove `theorem Solution.target : Bounty.Target`.

### `bounty.json` exact schema (validated by `Sq()` in `/proof-assets/app.js`)
Allowed keys only: `version`, `env`, `cluster`, `program`, `verify`, `campaign`.
```json
{
  "version": 1,
  "env": "lean-4.36.0-kit-0.2.0",
  "cluster": "mainnet-beta",
  "program": "3KJ6NJxvb9oWT5xQ4XnNhnYfXVZ6QiMqztf1KV3nxfZN",
  "verify": { "repo": "https://github.com/...", "commit": "<full-40-hex>" },
  "campaign": null
}
```
- `version`: integer `1` (required).
- `env`: non-empty environment name string (required).
- `cluster`: `"mainnet-beta"` or `"devnet"` (required).
- `program`: base58 pubkey string or `null` (optional).
- `verify`: `{ "repo": string, "commit": string }` or `null` (optional).
- `campaign`: string or `null` (optional).

### Pinned checker environment & keys (live `/api/config`, 2026-12-27)
| Field | Value |
| - | - |
| Env name | `lean-4.36.0-kit-0.2.0` |
| Docker image | `ghcr.io/lean-client/lean-proof-env:lean-4.36.0-kit-0.2.0-ffe4efa2c88d2b1e22095c1023262681444c73db` |
| `env_hash` / manifest digest | `2b3627611d0984189b16cce3d4f8d73b5dab4292b07a54ca729686cb32330c85` |
| Lean version | `4.36.0` (commit `611c117bfaf7`; `lean-4.36.0-linux.tar.zst` sha256 `2b7ab1ed8b92d2e6abfaf41344823b510064dbc9c0260cac73eb496ab2dea6eb`) |
| Libraries in image | `Std` + `lean-solana-kit` `v0.2.0` (`490190a5da8e195a93a172203863c15a6e5abf7f`: Kit, Spec) + `lean-svm` (`0b534f9df7dbb53c39579a1c89f827b26ae20e42`) + Node 18. **No Mathlib.** |
| `checker` Ed25519 key | `9k2DGopvP37JuN5BEhZgzR6j19QH2xPW8ENJi1LPLiRC` |
| `receipt_key` | `7AQD1iiPw8JeoWAkqhmDWcbfoSUHcHKuqByfYVVjw1pu` |
| `checker_commit` | `5f7fc15eadbea321e82fede75b36f01d356d1d03` |
| `market_program` | `AE7m5Xh5aSFEBLsxV2Jukm87yswsC7QnNAt8iSvLkJEj` |
| `config` | `FoLVhzvueKk3xpR9VbmbfhmkVwzEYwh1Y17s11ADEPVW` |
| `fee_vault` | `7MCtVUu9rnetkzynAgAKtA9kMcjuzEn87sC7hAiof58b` |
| `lean_mint` | `B2HU7PEkoKmhkMhfZa5tFN3YJdwLeLq6Fg85saoo111` (6 dec) |
| Free proof API base | `https://vault-api-production-0901df16.up.railway.app` (proxied on `https://leanclient.app`) |
| Directory flags | `free_version: 1`, `free_enabled: true`, `checking: "open"`, `records: 276` |

### Free proof submission, signing & `proof_id` derivation
1. **Statement manifest hash**: Sort included files lexicographically by UTF-8 path (including `program.so` if present). Concatenate `<sha256_hex>  <path>\n` (LF line endings, two spaces). `statement_hash = sha256(manifest_utf8)`.
2. **Signature 1 (statement upload for preflight)**:
   - Message bytes (UTF-8):
     ```text
     Lean Proof Market (<cluster>)
     I am uploading this statement package for the checker's preflight.
     statement: <statement_hash>
     ```
     (trailing `\n`).
   - `POST /api/statements` with `Content-Type: application/gzip`, `X-Wallet: <base58>`, `X-Signature: <base58_ed25519>`, body = `statement.tar.gz`.
   - Poll `GET /api/statements/<statement_hash>` until `preflight` is populated (UI polls 180 times at 5 s).
3. **Signature 2 (free proof publication, 0 SOL, no tx)**:
   - Message bytes (UTF-8):
     ```text
     Lean Proofs (<cluster>)
     Publish this proof for free. No transaction or reward.
     program: <program_base58>
     statement: <statement_hash>
     archive: <solution_archive_sha256>
     ```
     (trailing `\n`).
   - `POST /api/proofs/<statement_hash>` with `Content-Type: application/gzip`, `X-Wallet`, `X-Signature`, body = `solution.tar.gz`.
4. **Canonical `proof_id` (`leanclient.app/proofs/<proof_id>`)**:
   - `proof_id = sha256(message_2_utf8 + prover_base58)`.
   - Download endpoints: `GET /api/statements/<statement_hash>/package`, `GET /api/proofs/<proof_id>/archive`, `GET /api/proofs/<proof_id>`, `GET /api/programs/<program_id>`.
5. **Checker signature verification (`verify_receipts.py` & `app.js`)**:
   - For both `preflight` and `proof` items inside `receipt.json` (`{ id, preflight: {hash, record, signature}, proof: {hash, record, signature} }`):
     - `sha256(record.encode()) == item.hash`.
     - Verify Ed25519 signature by `checker` (`9k2DGopv...`) over `b"\xfflean-proof-market verdict v1\n" + sha256(record).digest()`.
     - (Separate deposit receipt domain separator in `app.js`: `b"\xfflean-proof-market receipt v1\n" + sha256(record).digest()` under `receipt_key`.)
   - `preflight` record fields: `v`, `kind="preflight"`, `cluster`, `statement_hash`, `env_hash`, `build_hash`, `program`, `x_s_sha256`, `kernel_print`, `flags`, `sanity: {satisfiable, discriminates}`, `tools: {lint, build, leanchecker, nanoda, compare, con_ron}`, `chain_match` (`"match"`), `result` (`"ok"`), `reason`, `started`, `finished`, `checker_commit`, `prev`.
   - `proof` record fields: `v`, `kind="proof"`, `cluster`, `market`, `config`, `program`, `prover`, `statement_hash`, `env_hash`, `build_hash`, `preflight_hash`, `archive_sha256`, `result` (`"accepted"`), `reason`, `tools: {leanchecker, nanoda, compare, con_ron}`, `export_sha256`, `log_sha256`, `started`, `finished`, `checker_commit`, `prev`.

### Local replay & receipt checks (`proofs/replay.py`, `proofs/verify_receipts.py`)
- `replay.py` checks `lean --version` contains `version 4.36.0,` and `611c117bfaf7`; compiles `Bounty.lean`, `Bounty/Sanity.lean`, `Solution.lean` in isolated temp dir with `-DwarningAsError=true`; compiles `Check.lean` asserting `example : Bounty.Target := Solution.target`; checks `#print axioms` for `Solution.target`, `Bounty.Sanity.satisfiable`, `Bounty.Sanity.discriminates` are empty or subsets of `{"propext", "Classical.choice", "Quot.sound"}`.
- `verify_receipts.py` checks `receipt.json` signatures, `statement_hash` manifest, `program.so` SHA-256 against `config/deployment.json`, `preflight_hash` linkage, `proof_id`, and (with `--online`) downloads `/api/proofs/<id>/archive` to verify `Solution.lean` byte equality.

### Accepted `reBase` mainnet model proofs (all prover `6X1p4m68PfpNtaNn2eu3dPtT61ZUugnoJAmgCY1M5eYe`)
| Claim | Program | `proof_id` (`leanclient.app/proofs/...`) | `statement_hash` | `archive_sha256` | `flags` |
| - | - | - | - | - | - |
| `farm` | `3KJ6NJ...nxfZN` | `1d3e84be0220594d68e8a37bfb3564180778c5630cfee70fd01674a0656a602e` | `895d036b...164c0d` | `9b40b741...13936` | 5 syscalls |
| `rates` | `3KJ6NJ...nxfZN` | `ccc278afee6c72d3f6fb096f6bb44b2d9c7aa0687f2be88c31ef006dfee72fbc` | `30ba14e8...fadd31` | `04434171...ec4a2d` | 5 syscalls |
| `router` | `3KJ6NJ...nxfZN` | `0da549c5998b4f60a2710e98ccf038516f66afd1630be5c13daead12b9d5c02c` | `11af4435...ae9ea` | `13533b41...dd2fb` | 5 syscalls |
| `observer` | `9r6KKs...bAb1R` | `968ab79a38f1217d6c73d3e61c068c6f60471e876ce39afbe596e2b3e644ed14` | `4837669c...48779` | `edbdc421...cc0e5` | 7 syscalls |

All 4 returned `chain_match: "match"`, `sanity: {satisfiable: true, discriminates: true}`, `lint/leanchecker/nanoda/compare: "accept"`, `con_ron: "accepted"`. On the Lean Client directory, these are **model proofs** (free submissions); program-level equivalence remains unproved.

## 2. Reproducible Rust sBPF v3 Build & Finalization Flow

Source: `docs/testing.md`, `programs/release/build_sbf.py`, `config/build.json`, `config/deployment.json`, `config/README.md`.

### Deterministic build recipe (`rebase-v5-sbf-3`)
- Host requirement: x86-64 Linux or WSL, Python 3.11+ stdlib only, host linker, executable `/tmp`, cached tools at `~/.cache/solana/v1.57/platform-tools`, cached crates in `~/.cargo/registry`.
- Toolchain / target / flags: `1.95.0-sbpf-solana-v1.57`, `sbpfv3-solana-solana`, `features: ["mainnet"]`, `--frozen --locked --offline --release`.
- Anti-drift controls:
  - Copies only locked crates + sparse index cache into temp `CARGO_HOME`; verifies every crate checksum from `Cargo.lock`.
  - Rejects any `build.rs` or ambient `.cargo/config(.toml)` in `ROOT` or parents.
  - Verifies SHA-256 of 6 pinned toolchain binaries (`cargo`, `rustc`, `librustc_driver-2a4df693b7fcbc1e.so`, `rust-lld`, `ld.lld`, `llvm-objcopy`).
  - `CARGO_NET_OFFLINE=true`, `CARGO_INCREMENTAL=0`, `SOURCE_DATE_EPOCH=0`.
  - `CARGO_ENCODED_RUSTFLAGS`: `--remap-path-prefix=<ROOT>=/src/rebase` and `--remap-path-prefix=<scratch>/cargo=/cargo`.
  - Custom `RUSTC_WRAPPER` (`sha256: de7a37ae...695a`) pins `-C metadata=rebase-v5-<crate>` for `farm_lab`, `treasury_lab`, `observation_lab`.
  - Injects 7 compile-time pubkey env bindings: `REBASE_ROUTER`, `REBASE_OBSERVER`, `REBASE_X`, `REBASE_FEE_WALLET`, `REBASE_POOL`, `REBASE_VAULT_X`, `REBASE_VAULT_Y`.
  - Strips via `llvm-objcopy --strip-all`.
  - Checks ELF magic (`\x7fELF`) and sBPF v3 flag (`int.from_bytes(payload[48:52], "little") == 3`).
  - Scans ELF bytes for leaked local paths (`ROOT`, `HOME`, temp dirs, `programs/release/.local/`).
  - **Zero-pads (never truncates)** to `minimum_payload_bytes` (`market`: `231,864`, `observer`: `94,608`).
  - Runs **2 clean passes** into distinct target dirs and requires byte-for-byte equality.

### Published `config/build.json` & `config/deployment.json` pins
| Role | Program ID | ProgramData | Deployed slot | Bytes | SHA-256 (from byte 45, incl. zero pad) |
| - | - | - | - | - | - |
| `market` (router + farm) | `3KJ6NJxvb9oWT5xQ4XnNhnYfXVZ6QiMqztf1KV3nxfZN` | `CMMZxtpivu32GYjcpZKz6dFL8qNdRRcE16u1k7uuUfDk` | `484347611` | `231,864` | `b1f1d4a73818cefc3f3e37883ce57bebaf3a663b507b8603230fb86083da5a48` |
| `observer` | `9r6KKsvm1iubwQgDKstKQqyZJxXr7KYA9MvAPBvAb1R` | `8xUtijG2ZFcYDrS7Tn4nUGiFfjgNZ4aBBq5WrJEAiKPK` | `484346565` | `94,608` | `2acfcf8035ee2ba94db171f149a125d365e8810d7c229ca270ae13d6cd4c1ae6` |

- `config/build.json`: `5,119` bytes, sha256 `0bda00cb4f9fbcb5788b7432dc6b37e98082090bc8ee11343e83494831b7f10c`.
- `mint`: `5tConchMtiR35zP76Vbz1uv8xoG5APhwchX36Cj8base` (classic SPL, 6 dec, Metaplex metadata `3nt5XWDokEjYK3qY8Y3GH95kttAbnQeURG6xa7SERUHE` **mutable: true**).
- `fee_wallet`: `J4Yg7EzCHGca3wL2c6aadMXr61NeCzNTk1gCuEbW6GjV`.
- `lpFeeRecipient` (hardcoded in `lp_fees.rs`): `Ei5R9iiaRryKPpGzXt4ZJUjZq6Bc6WfyPEG64nya4KLZ`.
- `pool` (Meteora DAMM v2): `4QSLGZqeMd6jPRFnEE6nwcorfkiD7sRPkU1T91BrtbKF`.
- Finalization: genesis `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`, deploy authority `4Q48SakfFLW1uhkuDRBz1KQFa5oY18si7VXbJ9zm3Yxj`, authority burn tx `2cfM5RSsDra2FDm3voGEGjZ7nJuEcnyk579G4RwWGRTgHN5GBM5XC3JQPC3FZzCQgCtsKHZYe7MdhLSXYVdGXa8m` at slot `484348360`, verified at slot `484348367` with `upgrade_authorities: { market: null, observer: null }` and `payloads_unchanged: true`.

### Independent on-chain verification rule
Loader-v3 (`BPFLoaderUpgradeab1e11111111111111111111111`) preserves prior ProgramData allocation and zero-fills unused tail bytes on upgrade. Verify: (1) ProgramData pointer from program account, (2) `deployed_slot`, (3) `upgrade_authority == None` (null), (4) SHA-256 and exact length of `programdata.data[45:]` including all trailing zeros.

## 3. `LLAUNCH1` Handover Interface (Lean Split / Instant DAMM v2)

Sources: `programs/treasury/src/damm.rs`, `programs/treasury/src/lp_fees.rs`, `keeper/launch.py`, `keeper/protocol.py`, `programs/handover.py`, `docs/protocol.md#launch-and-handover`.

### Pinned external programs
| Program | ID | Size / SHA-256 |
| - | - | - |
| Meteora DAMM v2 (`CP`) | `cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG` | external, own upgrade authority |
| Lean Split DAMM v2 (SOL) | `9NEgTJH6AD3deyLiWstiSPJ81whV5FArjpXXmkV83fbs` | `68,152 B` / `2e1c6ebdf14be80d924cc9d1a64f765898ba0b77d45dd5bee89496a3b53661ab` |
| Lean Instant DAMM v2 (SOL) | `5QF8ShqABQuYEyA1WESXtKYKVmvAVTD1cBgQtJAUbyDq` | `69,032 B` / `7932bffd0748c69e1a39a0348690b999986f8455687b3d9998437777e7720792` |

### `LLAUNCH1` 744-byte sale account layout (LE)
| Offset | Len | Field / constraint |
| - | - | - |
| `0..8` | 8 | Magic `b"LLAUNCH1"` |
| `8` | 1 | `auth_bump` for PDA `[b"auth", sale.key]` under `sale.owner` |
| `9..11` | 2 | `[0, 3]` (SOL DAMM v2) |
| `11` | 1 | Status: `1` = announced, `2` = finalized (required by `original_nft`) |
| `12..16` | 4 | `[6, 9, 0, 0]` (base dec 6, quote dec 9) |
| `16..48` | 32 | Base token mint `X` |
| `48..80` | 32 | Escrow ATA `[auth, TOKEN, X]` |
| `80..112` | 32 | Zeroes (SOL quote) |
| `112..144` | 32 | `launcher` (owner wallet) |
| `144..176` | 32 | `team_recipient` |
| `176..224` | 48 | `u64[6]`: `announced, start, end, deadline, soft, hard` |
| `224..248` | 24 | `u64[3]`: `contributors, pool_tokens, team` |
| `320..352` | 32 | DAMM v2 `pool` PDA (`[b"cpool", max(X, wSOL), min(X, wSOL)]`) |
| `356..360`, `372..376` | 4+4 | Discontiguous `u64` `wallet_limit` |
| `448..464` | 16 | `u64[2]`: `pool_bps, protocol` |
| `464..468` | 4 | Handover mode `[1, 0, 4, mint_pda_bump]` |
| `468..472` | 4 | Zeroes |
| `472..504` | 32 | Receiving `router` program ID |
| `504..536` | 32 | Expected `router` ProgramData SHA-256 (padded payload) |
| `536..568` | 32 | Mint authority destination PDA `[b"mint"]` under `router` |
| `568..600` | 32 | Seed `b"mint"` zero-padded to 32 B |
| `600` | 1 | `fill` (`0` = pro rata, `1` = stop at cap / FCFS) |
| `601` | 1 | LP lock flag (`1` = unlocked to destination PDA) |
| `602..644` | 42 | `FeeTerms` struct `<BBHQQQHHHII` |
| `644..676` | 32 | LP recipient PDA (must equal `mint` PDA) |
| `676..712` | 36 | Zeroes (empty AMM config + reserved) |
| `712..744` | 32 | `lpKey`: original DAMM position NFT mint (Token-2022) |

### Handover & activation rules
- `Announce` ix data is `304` bytes (or `312` with `u64` wallet limit suffix); tag `0`. `Announce[196:304]` copies verbatim to `LLAUNCH1[600:708]`. In immediate Instant mode, `start == 0` and `end` is duration. Adjacent prior ix must be SPL `SetAuthority(MintTokens)` (`[6, 0, 1] + auth_pda`).
- On-chain `original_nft(sale, pair)` checks `!sale.executable`, `sale.len == 744`, `pair[648..680] == find_pda([b"auth", sale.key], sale.owner)`, `LLAUNCH1`, `d[11] == 2`, `d[16..48] == X`, `d[320..352] == PAIR`. It does **not** pin launcher ID or sale terms (keeper pins both launcher IDs and hashes).
- `verify_position` requires unlocked position (`d[168..200] == 0`), owner `CP`, 408 B layout discriminator `[170,188,143,228,122,64,247,208]`, Token-2022 NFT account `165 B` or `170 B` with `ImmutableOwner` extension (`[2, 7, 0, 0, 0]`), `amount == 1`, no delegate, no close authority.
- Tag `6` (`PREPARE`, 13 accounts) initializes empty custody; tag `3` (`ADOPT`, 26 accounts) requires physical supply in `1..=100_000_000_000` (100,000 reBase), retains `floor(inherited_L / 100)` in the passive original position, redeposits supported remainder into the router's working position (`lp` PDA), records dust, activates farm once.
- Routine `reprice` (tag `2`) requires **21 accounts** with read-only `observations` (`303 B`, `DAMMOBS1`) immediately before writable `farm`.
- **ToroSOL v2 integration verdict**: **Do not route core Token-2022 LST through `LLAUNCH1` / DAMM v2.** Reason (cross-checked with `#726`): Lean Fair Launch charges a `5%` launch skim on accepted contributions, and Meteora DAMM v2 accepts classic SPL raise mints only (no Token-2022). Only build an optional `LLAUNCH1` adapter if ToroSOL v2 later issues a separate classic-SPL wrapper token.

## 4. DefiLlama Adapter & `rebase.ag` Honest-Disclosure Gaps

### Live DefiLlama adapter (`DefiLlama-Adapters/main/projects/rebase/index.js`)
```js
const router = '3KJ6NJxvb9oWT5xQ4XnNhnYfXVZ6QiMqztf1KV3nxfZN'
const POSITION_SIZE = 49
// getProgramAccounts filtered by dataSize: 49, sums (account.lamports - rent) as native SOL
// timetravel: false, start: '2026-12-22'
```
- `https://api.llama.fi/protocol/rebase` (live 2026-12-27): `id: "9741"`, `name: "reBase"`, `category: "Farm"`, `audits: "0"`, `audit_links: null`, `url: ""`, `domain: "https://rebase.ag"`, `chains: ["Solana"]`, `raises: []`, `hacks: []`, latest TVL `$118,022.23` (`1,978.14353 SOL`). No DefiLlama `fees` or `dexs` adapter (both returned HTTP 400).
- **Fact check on `"defiAI"` label**: `"defiAI"` does **not** appear anywhere in live `api.llama.fi/protocol/rebase` (`category: "Farm"`), `DefiLlama-Adapters/main/projects/rebase/index.js`, `rebase.ag` fetched JS bundles (`index`, `home`, `core`, `works`, `band`, `docs`, `farm`, `tokenomics`, `market`, `store`), `config/token-metadata.json`, or `rebasedag/rebase-protocol` HEAD (`21067e0c`). Record it as unverified / absent from live fetched artifacts (do not claim it is currently displayed there).

### Exact `rebase.ag` / `reBase` disclosure gaps & decoded syscalls
1. **`audits: "0"`**: Zero independent security audits on DefiLlama (`audit_links: null`).
2. **Model equivalence unproved**: All 4 Lean Client receipts prove properties of hand-written `Std` mathematical models only; `README.md` and `proofs/README.md` state Rust/sBPF equivalence remains unproved.
3. **Unmodelled Solana syscalls** (decoded via Murmur3_32 seed `0` from `receipt.json` `flags`):
   - `0x434371f8` -> `sol_memmove_` (observer only)
   - `0x48504a38` -> `sol_try_find_program_address` (both)
   - `0x686093bb` -> `sol_panic_` (both)
   - `0x85532d94` -> `sol_get_stack_height` (observer only)
   - `0xb6fc1a11` -> `abort` (both)
   - `0xbf7188f6` -> `sol_get_rent_sysvar` (both)
   - `0xd7449092` -> `sol_invoke_signed_rust` (both)
4. **Disclosed `5%` web deposit fee**: On-chain farm allows depositors to pick `0..500 bps` (`docs/protocol.md`). In `rebase.ag` (`rb_index.js`), `xe = 500n` and `T(e) = { fee: e * 500n / 10000n, net: e - t }` applies the **disclosed 5% web deposit fee** (`500 bps`) to `J4Yg7EzC...` (`rebase.ag` shows `"Added to stake"` vs `"Total from wallet"`). LP trading fees separately route to `Ei5R9iia...` (plus 10% of gross rebase mints accrue to treasury).
5. **Other honesty / UX gaps**: Mutable Metaplex mint metadata (`mutable: true`); `leanclient.app` directory shows `build_match=none` and `0/0/0` counted bytecode/source/model claims despite 4 free receipts (`#726`); external DAMM v2 retains its own upgrade authority; DefiLlama TVL excludes Meteora LP, rewards, and treasury.

### How ToroSOL v2 strictly eclipses reBase
| Dimension | reBase | ToroSOL v2 target |
| - | - | - |
| Deposit fee | Disclosed `5%` web deposit fee (`0..500 bps` on-chain) | `0%` deposit/redeem fee; deterministic slot-time ratchet/decay T22 transfer fee (`EpochFeeMath` / `SlotReferenceFee`) with hard ceiling and live readout |
| Program immutability | Both frozen, mutable mint metadata | Frozen core ELF + PDA-owned T22 authorities + `freezeAuth=None` + immutable metadata (target) |
| Build match | `config/build.json` published; `leanclient` `build_match=none` | Reproducible sBPF v3 Docker build + ProgramData hash verified pre-freeze + `build_match=match` |
| Formal proofs | 4 free `Std` model proofs; `0/0/0` counted | Free `Std` model proofs (core + `cascades.md` Stage 1) plus target `source`/`bytecode` claims on compact core ELF |
| Honest disclosures | `audits: 0` on DefiLlama; disclosed `5%` web deposit fee | Compact pill bar beside CTA: `audits: 0`, `0% dep fee`, live slot ratchet/decay toll + hard ceiling, live reserve, proof scope + unmodelled syscalls, net-ledger caveat |
| UX (`uiux-rules`) | Multi-page docs/tokenomics/farm split | One screen, live NAV + withdrawable reserve first, smart defaults, single `Mint / Redeem` CTA |

## 5. `cascades.md` Math, Local Assets & Staged Multifamily Longtail Plan

### Core `cascades.md` equations (gist `6979b7e4d1e021c2df1bff265708cebf`, `4a8b62cc`)
Setup: `M >= 2` underlying families, each retaining its original (untaxed) plus `n` Token-2022 wrapped assets (`m = n + 1`). All `P` pools in the complete graph funded with capital `L`, comparable fixed CLMM ranges, local depth `D = kappa * L`. Consistent shock vector `u_1..u_M`, `eps_{ab} = |u_a - u_b|`, `S_M = sum_{a<b} |u_a - u_b|`.
- Equal families: `P = M * m * (M * m - 1) / 2`, `K_pool = L * P`.
- Local zero-burn triangle schedule (`Pi(q) = r_k*q - 3*q^2/(2D)`, `q_k = D*r_k/3`, `r_{k+1} = (2/3)*r_k`, `sum q_k = D*eps_{ab}`):
  - Aggregate pool turnover: `V = (5*m^2 - 4) * kappa * L * S_M`.
  - Taxable wrapped-transfer turnover (counted once per transfer): `T = 4 * n * (n + 1) * kappa * L * S_M` (`2x` direct correction).
  - First-order proportional burn (`f = 10^-6` stipulated; asymptotic, not numerical error bound): `B = 4 * f * kappa * L * n * (n + 1) * S_M + O(f^2)`.
- Mean pairwise shock `mu_M = 2*S_M / (M*(M - 1))`, gross burn yield on pool capital:
  `Y_M = B / K_pool = 4 * f * kappa * n * mu_M * (M - 1) / (M*(n + 1) - 1)`.
  - **Fixed mean `mu_M = mu > 0` (realizable over bounded width `w_M = 3*mu*(M-1)/(M+1) < 3*mu`)**: strictly increasing, `Y_{M+1} - Y_M = 4*f*kappa*n^2*mu / ([M*(n+1)-1]*[(M+1)*(n+1)-1]) > 0`, bounded limit `Y_M -> 4*f*kappa*n*mu / (n + 1)`.
  - **Fixed outer spread `eps`**: `S_M = eps*M*(M+1)/6`, `Y_M = 4*f*kappa*n*eps*(M+1) / (3*[M*(n+1)-1])`, **strictly decreasing** with `M`.
- **Literal-addition yield gate** (adding family with shock `v`, `G(v) = sum_{a=1}^M |v - u_a|`): improves leading gross yield iff `G(v) > S_M * (2*m*M + m - 1) / (M * (m*M - 1))`.
- **Unequal family sizes** (`m_a` total assets in family `a`, `N = sum m_a`): `P = N*(N - 1)/2`, `V = D * sum_{a<b} (5*m_a*m_b - 4) * |u_a - u_b|`, `T = D * sum_{a<b} (4*m_a*m_b - 2*m_a - 2*m_b) * |u_a - u_b|`.
- **Honest net-ledger caveat**: Gross burn yield on pool capital is **not** consolidated net profit. Backing capital, external price gains/losses, outside arbitrage extraction, LVR, ownership, nonexempt redemption/router hops, fixed gas costs, and the full shock/return cycle must enter the net ledger. Scaling all balances equally multiplies burns, capital, and wealth equally without changing ROI.

### Read-only inventory of existing `cascades` & longtail artifacts
| Artifact | Observed state | Blocker / note |
| - | - | - |
| Gist `6bc859e24401e5973961f4e51ff5cbc6` (`cascades-lean-build-20261226.log`, `cascades-lean-verify-20261226.out`) | `Build completed successfully (6608 jobs).`; `92` theorems verified, `0` non-standard axioms (`[propext, Classical.choice, Quot.sound]`). | **Imports Mathlib** (`Mathlib.Analysis.*`, `Mathlib.Data.Fintype.BigOperators`, `Mathlib.Tactic`); cannot upload verbatim to Lean Client `lean-4.36.0-kit-0.2.0` (`Std` only). |
| `/Users/stacc/.fold-staging/git/.gemini_antigravity_scratch_cascades-lean` | Git metadata snapshot + `unpushed.bundle` (`72,185 B`, head `ebba30b6`, branch `v2-upgrade`, 13 modules / 198 audited theorems per commit msg; `#733` notes remote `origin/v2-upgrade` matches `ebba30b6`). | Snapshot only; not re-built in this pass. |
| `/Users/stacc/.gemini/antigravity/scratch/kash-longtail-stack` | Contains only `ops/run_with_timeout.sh` (bounded shell timeout runner). | No wrapper factory or pool code present there. |

### Staged rollout (all on-chain deploys paused pending explicit user confirmation)
1. **Stage 0 (Core ToroSOL v2 + Lean Client model proofs + UI/UX)**:
   - Compact immutable core ELF (target `150..325 KB`, `~0.40..0.84 SOL` permanent rent vs `~1.97 SOL` monolith), immutable PDA authorities, hard ceilings preserving **deterministic real-time slot ratchet/decay** transfer-fee mechanics (`EpochFeeMath` / `SlotReferenceFee`, ratcheting up with use and decaying down over time), `0%` deposit fee, direct vault/StakePool + Orca CLMM, reproducible sBPF build + pre-freeze ProgramData SHA-256 check, burn upgrade authority to `None`.
   - Submit free Lean `4.36.0` `Std` model proofs from `ToroFormal` (`0 SOL`, 2 wallet signatures each) with explicit Rust-to-Lean omissions; target `source`/`bytecode` claims on compact core ELF.
   - Single-CTA UI/UX displaying live NAV, live withdrawable reserve, toll/ceiling/break-even, `audits: 0`, proof scope pill, unmodelled syscalls.
2. **Stage 1 (`cascades.md` Lean Client proof package, `Std`-only)**:
   - Distill core algebraic identities from `cascades.md` / `cascades-lean` into **pure Lean 4.36.0 `Std` (`Bounty.lean`, `Bounty/Sanity.lean`, `Solution.lean`)** over `Nat`/`Int`/exact rationals (no Mathlib): `P`, `V`, `T`, triangle step contraction `2/3`, fixed-mean `Y_{M+1} - Y_M > 0`, fixed-spread decrease, literal-addition gate `G(v)`, unequal-family `T`, closed-system zero-sum conservation.
   - Keep full Mathlib `cascades-lean` linked as external real-analysis companion (`verify.repo` + `commit`). Explicitly label these proofs as **mathematical model proofs, not bytecode equivalence**.
3. **Stage 2 (Multifamily longtail wrapper factory `ws`)**:
   - Factory deploying `M >= 2` families, `n` Token-2022 wrappers each (`P = N(N-1)/2` complete-graph CLMM pools, supporting unequal `m_a` and `T = D*sum(4*m_a*m_b - 2*m_a - 2*m_b)|u_a-u_b|`).
   - Built-in **literal-addition yield gate** pre-launch check evaluating `G(v)` vs `S_M*(2*m*M + m - 1)/(M*(m*M - 1))` from real historical shock vectors, defaulting to block/warn when adding near the median fails the gate.
   - Mandatory compact UI/UX disclosure strip directly beside every wrapper/pool CTA: (a) **Gross burn yield != net profit** (backing, LVR, external price PnL, gas, outside arb in net ledger), (b) **Fixed-mean vs Fixed-spread** mode toggle/pill (explicitly showing yield *decreases* under fixed spread), (c) `model proof != bytecode equivalence` + `audits: 0` + live pool/toll caps.
