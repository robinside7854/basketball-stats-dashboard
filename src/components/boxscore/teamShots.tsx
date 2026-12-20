// 파란날개 박스스코어 야투 상세(2026-12-20 사용자 「박스스코어 안 야투 상세도 볼 수 있으면」)
//   슛 종류 넷(레이업·골밑·미들·3점) — 미라클 박스스코어·파란날개 스탯 탭과 같은 표(`ShotBreakdown`).
//   재료 이름은 `/api/stats/season` 과 같게 lu_* · ds_* · md_* (3점은 fg3m·fg3a).
import { ShotBreakdown, type TotalLine } from '@/components/league/boxscore/statTable'

export type ShotFields = {
  lu_m?: number; lu_a?: number; ds_m?: number; ds_a?: number; md_m?: number; md_a?: number
  fg3m?: number; fg3a?: number
}
type ShotEvent = { type: string; result: string | null; player_id: string | null }

const KIND: Record<string, 'lu' | 'ds' | 'md'> = { shot_layup: 'lu', shot_post: 'ds', shot_2p_mid: 'md' }

/** 한 경기 이벤트 → 선수별 레이업·골밑·미들 성공/시도 */
export function shotsFromEvents(events: ShotEvent[]): Record<string, Required<Pick<ShotFields, 'lu_m' | 'lu_a' | 'ds_m' | 'ds_a' | 'md_m' | 'md_a'>>> {
  const out: Record<string, { lu_m: number; lu_a: number; ds_m: number; ds_a: number; md_m: number; md_a: number }> = {}
  for (const e of events) {
    const k = KIND[e.type]
    if (!k || !e.player_id) continue
    const r = (out[e.player_id] ??= { lu_m: 0, lu_a: 0, ds_m: 0, ds_a: 0, md_m: 0, md_a: 0 })
    r[`${k}_a`]++
    if (e.result === 'made') r[`${k}_m`]++
  }
  return out
}

/** 팀 합계 줄용 — 선수 줄을 더한다 */
export function sumShots(rows: ShotFields[]): ShotFields {
  const t = { lu_m: 0, lu_a: 0, ds_m: 0, ds_a: 0, md_m: 0, md_a: 0, fg3m: 0, fg3a: 0 }
  for (const r of rows) for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += r[k] ?? 0
  return t
}

export function TeamShotBox({ r }: { r: ShotFields }) {
  const line = {
    lay_m: r.lu_m ?? 0, lay_a: r.lu_a ?? 0, post_m: r.ds_m ?? 0, post_a: r.ds_a ?? 0,
    mid_m: r.md_m ?? 0, mid_a: r.md_a ?? 0, fg3m: r.fg3m ?? 0, fg3a: r.fg3a ?? 0,
  } as unknown as TotalLine
  return <ShotBreakdown r={line} />
}
