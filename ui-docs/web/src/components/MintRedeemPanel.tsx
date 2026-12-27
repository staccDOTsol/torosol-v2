import { useCallback, useEffect, useMemo, useState } from 'react'
import { LAMPORTS_PER_SOL, MAINNET_V1, V2_TARGET, fmtBps, fmtSol, shortKey } from '../lib/constants'
import type { LiveTelemetrySnapshot } from '../lib/rpc'
import {
  buildStakePoolTxBytes,
  clientRpcChain,
  computeRouteSummary,
  fetchLatestBlockhash,
  sendSignedTxBase64,
  simulateTxBase64,
  type TradeDirection,
} from '../lib/txBuilder'
import {
  connectWalletEntry,
  disconnectWalletSession,
  discoverWallets,
  signAndSendLegacyTx,
  type ConnectedWalletSession,
  type WalletEntry,
} from '../lib/wallet'

interface MintRedeemPanelProps {
  telemetry: LiveTelemetrySnapshot
}

type TxStage = 'idle' | 'connecting' | 'simulating' | 'signing' | 'confirmed' | 'error'

export function MintRedeemPanel({ telemetry }: MintRedeemPanelProps) {
  const [direction, setDirection] = useState<TradeDirection>('mint')
  const [amountStr, setAmountStr] = useState('0.1')
  const [slippageBps, setSlippageBps] = useState(50)
  const [needsNewAta, setNeedsNewAta] = useState(true)

  const [wallets, setWallets] = useState<WalletEntry[]>([])
  const [showWalletPicker, setShowWalletPicker] = useState(false)
  const [session, setSession] = useState<ConnectedWalletSession | null>(null)
  const [txStage, setTxStage] = useState<TxStage>('idle')
  const [txError, setTxError] = useState<string | null>(null)
  const [txSig, setTxSig] = useState<string | null>(null)
  const [simUnits, setSimUnits] = useState<number | null>(null)

  useEffect(() => {
    const sync = () => setWallets(discoverWallets(() => setWallets(discoverWallets())))
    sync()
    const t = window.setTimeout(sync, 400)
    return () => window.clearTimeout(t)
  }, [])

  const amountNum = Number(amountStr)
  const summary = useMemo(
    () =>
      computeRouteSummary({
        direction,
        amountInput: Number.isFinite(amountNum) ? amountNum : 0,
        slippageBps,
        needsNewAta,
        telemetry,
      }),
    [direction, amountNum, slippageBps, needsNewAta, telemetry],
  )

  const outLabel =
    direction === 'mint'
      ? `${fmtSol(summary.estimatedGrossOutAtoms, 6)} toroSOL`
      : `${fmtSol(summary.estimatedGrossOutAtoms, 6)} SOL`
  const minOutLabel =
    direction === 'mint'
      ? `${fmtSol(summary.minOutAtoms, 6)} toroSOL`
      : `${fmtSol(summary.minOutAtoms, 6)} SOL`

  const connectWith = useCallback(async (entry: WalletEntry) => {
    setTxError(null)
    setTxSig(null)
    setTxStage('connecting')
    try {
      const next = await connectWalletEntry(entry)
      setSession(next)
      setShowWalletPicker(false)
      setTxStage('idle')
    } catch (err) {
      setTxStage('error')
      setTxError(err instanceof Error ? err.message : 'Wallet connection rejected')
    }
  }, [])

  const handleDisconnect = useCallback(async () => {
    if (session) await disconnectWalletSession(session)
    setSession(null)
    setTxStage('idle')
    setTxError(null)
    setTxSig(null)
  }, [session])

  const handlePrimaryAction = useCallback(async () => {
    setTxError(null)
    setTxSig(null)
    setSimUnits(null)

    if (!session) {
      const detected = discoverWallets()
      setWallets(detected)
      if (detected.length === 1) {
        await connectWith(detected[0]!)
      } else if (detected.length > 1) {
        setShowWalletPicker(true)
      } else {
        setTxStage('error')
        setTxError('No Solana browser wallet detected (Phantom, Solflare, Backpack, Jupiter, OKX).')
      }
      return
    }

    if (summary.amountInAtoms <= 0n || summary.exceedsReserve) return
    const rpcUrls = clientRpcChain()

    try {
      setTxStage('simulating')
      const blockhash = await fetchLatestBlockhash(rpcUrls)
      const built = buildStakePoolTxBytes({
        direction,
        ownerAddress: session.address,
        amountAtoms: summary.amountInAtoms,
        recentBlockhash: blockhash,
        managerFeeAccount: telemetry.stakePool?.managerFeeAccount ?? MAINNET_V1.managerFeeAccount,
      })
      const sim = await simulateTxBase64(rpcUrls, built.txBase64)
      setSimUnits(sim.unitsConsumed)
      if (!sim.ok) {
        setTxStage('error')
        setTxError(`Simulation blocked send: ${sim.error ?? 'unknown error'}`)
        return
      }

      setTxStage('signing')
      const sig = await signAndSendLegacyTx({
        session,
        txBytes: built.txBytes,
        broadcastSignedBase64: (signedBase64) => sendSignedTxBase64(rpcUrls, signedBase64),
      })
      setTxSig(sig)
      setTxStage('confirmed')
    } catch (err) {
      setTxStage('error')
      setTxError(err instanceof Error ? err.message : 'Transaction cancelled or failed')
    }
  }, [session, connectWith, summary.amountInAtoms, summary.exceedsReserve, direction, telemetry.stakePool?.managerFeeAccount])

  const busy = txStage === 'connecting' || txStage === 'simulating' || txStage === 'signing'
  const ctaLabel = !session
    ? txStage === 'connecting'
      ? 'Connecting...'
      : 'Connect Wallet'
    : txStage === 'simulating'
      ? 'Simulating...'
      : txStage === 'signing'
        ? 'Confirm in Wallet...'
        : summary.exceedsReserve
          ? 'Instant redeem capped'
          : direction === 'mint'
            ? `Mint ${amountStr || '0'} SOL`
            : `Redeem ${amountStr || '0'} toroSOL`

  return (
    <section className="panel cta-panel" aria-label="Mint and Redeem">
      <div className="panel-head">
        <div className="head-stack">
          <h2>
            {direction === 'mint'
              ? telemetry.depositFeeBps !== null
                ? `Mint toroSOL (v1 active pool ${(telemetry.depositFeeBps / 100).toFixed(2)}% | v2 0%)`
                : 'Mint toroSOL (v1 active pool | v2 0%)'
              : 'Redeem SOL (v1 direct reserve)'}
          </h2>
          {session && (
            <button type="button" className="btn-mini mono" onClick={() => void handleDisconnect()} title="Disconnect wallet">
              {session.name}: {shortKey(session.address)} x
            </button>
          )}
        </div>
        <div className="seg">
          <button
            type="button"
            className={direction === 'mint' ? 'seg-btn active' : 'seg-btn'}
            onClick={() => {
              setDirection('mint')
              setTxError(null)
              setTxSig(null)
            }}
          >
            Mint
          </button>
          <button
            type="button"
            className={direction === 'redeem' ? 'seg-btn active' : 'seg-btn'}
            onClick={() => {
              setDirection('redeem')
              setTxError(null)
              setTxSig(null)
            }}
          >
            Redeem
          </button>
        </div>
      </div>

      <div className="cta-layout">
        <div className="cta-controls">
          <div className="input-row">
            <label htmlFor="tx-amount" className="field-label">
              {direction === 'mint' ? 'SOL in' : 'toroSOL in'}
            </label>
            <div className="quick-amounts">
              {['0.1', '0.5', '1', '5'].map((v) => (
                <button
                  key={v}
                  type="button"
                  className={amountStr === v ? 'chip active' : 'chip'}
                  onClick={() => setAmountStr(v)}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          <input
            id="tx-amount"
            type="number"
            min="0"
            step="0.01"
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
            className="num-input"
            aria-label="Amount"
          />

          <div className="compact-options">
            <label className="inline-opt">
              Slippage
              <select
                value={slippageBps}
                onChange={(e) => setSlippageBps(Number(e.target.value))}
                className="mini-select"
              >
                <option value={25}>25 bps</option>
                <option value={50}>50 bps</option>
                <option value={100}>100 bps</option>
                <option value={150}>150 bps</option>
              </select>
            </label>
            {direction === 'mint' && (
              <label className="inline-opt">
                <input
                  type="checkbox"
                  checked={needsNewAta}
                  onChange={(e) => setNeedsNewAta(e.target.checked)}
                />
                1st-time T22 ATA rent
              </label>
            )}
          </div>

          <button
            type="button"
            className="cta-primary"
            onClick={() => void handlePrimaryAction()}
            disabled={busy || (Boolean(session) && (!Number.isFinite(amountNum) || amountNum <= 0 || summary.exceedsReserve))}
          >
            {ctaLabel}
          </button>

          {showWalletPicker && !session && wallets.length > 0 && (
            <div className="wallet-row" aria-label="Select browser wallet">
              {wallets.map((w) => (
                <button
                  key={w.key}
                  type="button"
                  className="chip"
                  onClick={() => void connectWith(w)}
                >
                  {w.name}
                </button>
              ))}
            </div>
          )}

          {txSig && (
            <div className="tx-status tx-ok" data-testid="tx-confirmed">
              <span>Sent</span>
              <a href={`https://explorer.solana.com/tx/${txSig}`} target="_blank" rel="noreferrer" className="mono">
                {shortKey(txSig, 8)} on Explorer
              </a>
            </div>
          )}

          {txError && (
            <div className="tx-status tx-err" role="alert">
              {txError}
            </div>
          )}

          <div className="cta-guard">
            {summary.routeLabel} | simulateTransaction preflight before wallet prompt | Zero keys handled.
            {simUnits !== null ? ` Last sim: ${simUnits.toLocaleString('en-US')} CU.` : ''}
          </div>
        </div>

        <aside className="disclosure-box" aria-label="Pre-approval factual disclosure">
          <div className="disc-title">Beside-Action Summary</div>
          <dl className="disc-list">
            <div>
              <dt>Est. out / min</dt>
              <dd className="mono">{outLabel} / {minOutLabel}</dd>
            </div>
            <div>
              <dt>Destination</dt>
              <dd className="mono">{shortKey(summary.destination, 6)} (ix {summary.instructionDiscriminator})</dd>
            </div>
            <div>
              <dt>Fees</dt>
              <dd className="mono">
                dep {fmtBps(summary.depositFeeBps)} | wd {fmtBps(summary.withdrawalFeeBps)} | T22 {summary.activeT22TollBps} bps
              </dd>
            </div>
            <div>
              <dt>Rent</dt>
              <dd className="mono">
                {summary.ataRentLamports > 0
                  ? `${(summary.ataRentLamports / LAMPORTS_PER_SOL).toFixed(5)} SOL (ATA)`
                  : '0 SOL'}
              </dd>
            </div>
            <div>
              <dt>Slippage</dt>
              <dd className="mono">{summary.slippageBps} bps</dd>
            </div>
            <div>
              <dt>Signer / Auth</dt>
              <dd>{summary.authorityTruth}</dd>
            </div>
            <div>
              <dt>Proof / Audit</dt>
              <dd>
                audits: {V2_TARGET.auditsCount} |{' '}
                <a href={V2_TARGET.leanClientUrl} target="_blank" rel="noreferrer" className="inline-link">
                  Lean Client frozen/match
                </a>{' '}
                (model only)
              </dd>
            </div>
          </dl>
          {summary.exceedsReserve && (
            <div className="inline-warn">
              Instant redeem capped: exceeds current liquid ReserveStake.
            </div>
          )}
        </aside>
      </div>
    </section>
  )
}
