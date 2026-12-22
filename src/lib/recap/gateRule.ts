// 리캡 자동 공개 판정(순수 함수) — 규칙 설명은 gate.ts
import { RECAP_DAY_GAMES, RECAP_QUIET_HOURS } from './config'

export type RecapGate = { open: boolean; done: number; total: number }
export type GateGame = { id: string; is_started: boolean | null; is_complete: boolean | null; youtube_url: string | null }

/** 순수 판정 — lastEventAt = 그날 마지막으로 적은 기록의 시각(ms) */
export function recapGateOf(games: GateGame[], lastEventAt: number | null, now: number): RecapGate {
  const real = games.filter(g => g.is_started || g.is_complete || g.youtube_url)
  const done = real.filter(g => g.is_complete).length
  const settled = done >= RECAP_DAY_GAMES || (lastEventAt != null && now - lastEventAt >= RECAP_QUIET_HOURS * 3600_000)
  return { open: done > 0 && done === real.length && settled, done, total: real.length }
}
