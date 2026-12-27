// Cloudflare Worker staging entrypoint (preview only; NOT deployed to live prod).
import { DEFAULT_RPC_FALLBACK_URLS, V2_TARGET } from './lib/constants'
import { fetchLiveTelemetryWithFallback } from './lib/rpc'

export interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> }
  SOLANA_RPC_URL?: string
  V2_PROGRAM_ID?: string
  LEAN_CLIENT_STATUS?: string
  AUDITS_COUNT?: string
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

function rpcChainFor(env: Env): string[] {
  const primary = env.SOLANA_RPC_URL?.trim()
  if (!primary) return [...DEFAULT_RPC_FALLBACK_URLS]
  return [primary, ...DEFAULT_RPC_FALLBACK_URLS.filter((u) => u !== primary)]
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const rpcChain = rpcChainFor(env)

    if (url.pathname === '/v1/status') {
      const snap = await fetchLiveTelemetryWithFallback(rpcChain)
      return new Response(
        JSON.stringify(
          {
            environment: 'staging',
            v2ProgramId: env.V2_PROGRAM_ID || V2_TARGET.programId,
            audits: Number(env.AUDITS_COUNT ?? V2_TARGET.auditsCount),
            leanClientStatus: env.LEAN_CLIENT_STATUS || V2_TARGET.leanClientStatus,
            rpcHost: snap.status === 'live' ? new URL(snap.rpcUrl).host : null,
            status: snap.status,
            slot: snap.slot,
            epoch: snap.epoch,
            navSolPerToken: snap.stakePool?.navSolPerToken ?? null,
            reserveWithdrawableLamports: snap.reserveWithdrawableLamports?.toString() ?? null,
            depositFeeBps: snap.depositFeeBps,
            withdrawalFeeBps: snap.withdrawalFeeBps,
            olderBps: snap.mint?.olderBps ?? null,
            newerBps: snap.mint?.newerBps ?? null,
            activeBps: snap.mint?.activeBps ?? null,
            roundTripBreakEvenBps: snap.roundTripBreakEvenBps,
            error: snap.error,
          },
          null,
          2,
        ),
        { status: 200, headers: JSON_HEADERS },
      )
    }

    if (url.pathname === '/v1/defillama-tvl') {
      const snap = await fetchLiveTelemetryWithFallback(rpcChain)
      const backingLamports =
        snap.stakePool && snap.reserveRentFloorLamports !== null
          ? (snap.stakePool.totalLamports > snap.reserveRentFloorLamports
              ? snap.stakePool.totalLamports - snap.reserveRentFloorLamports
              : 0n)
          : null
      return new Response(
        JSON.stringify({
          methodology: 'Native SOL in StakePool custody minus reserve rent floor; excludes treasury and external DEX LP.',
          rpcHost: snap.status === 'live' ? new URL(snap.rpcUrl).host : null,
          status: snap.status,
          slot: snap.slot,
          solanaLamports: backingLamports?.toString() ?? null,
          error: snap.error,
        }),
        { status: 200, headers: JSON_HEADERS },
      )
    }

    return env.ASSETS.fetch(request)
  },
}
