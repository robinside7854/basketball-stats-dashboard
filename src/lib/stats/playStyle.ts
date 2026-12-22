// 선수 카드 「플레이스타일」 (2026-10-26 운영진) — 공격·수비·리바운드를 한데 묶은 성향. 순수 함수.
//
// 재료
//   · 하루 평균(블록·스틸·공격/수비 리바운드)과 그 백분위 — 모집단은 레이더와 같은 자격 집단(detail 라우트의 eligibleForRank).
//   · 막아낸 슛 위치 — 블록 이벤트에는 위치가 없어서, 같은 경기·같은 쿼터에서 **상대 팀이 놓친 슛 중 영상 시각이 가장 가까운 것**
//     (6초 안)을 그 블록의 대상으로 본다(pairBlockedShots). 미라클 블록 358건 중 88%가 짝지어졌다(2026-10-26 실측).
//   · 공격은 야투 시도 비중(레이업·골밑·미드·3점)과 어시스트 백분위.
// 문턱은 아래 상수 하나씩 — 화면에서 다시 정하지 말 것.

import type { PlayerStat } from '@/types/league'

export type BlockZone = 'rim' | 'mid' | 'three'
export type StyleTag = { key: string; label: string; side: 'offense' | 'defense' | 'rebound' }

/** 블록 ↔ 상대 놓친 슛 짝짓기 최대 간격(초) */
export const BLOCK_PAIR_WINDOW = 6
/** 성향을 말하려면 필요한 최소 표본 */
export const MIN_REB_FOR_LEAN = 10
export const MIN_FGA_FOR_LEAN = 20
/** 림 프로텍터 — 블록 백분위와, 막은 슛 중 림(레이업·골밑) 비중 */
export const RIM_PROTECT_PCT = 80
export const RIM_SHARE_MIN = 60
/** 수비 성향 — 블록·스틸 백분위 차이 */
export const DEF_LEAN_GAP = 20
/** 리바운드 성향 — 「내 리바운드 중 공격 리바 비중」을 리바운드 10개 이상 선수끼리 줄 세워
 *  아래 1/3 = 수비 리바 위주, 위 1/3 = 공격 리바 적극. (2026-10-26 운영진: 리그 평균 ±10%p 기준은 폭이 좁아
 *  수비 지향이 뚜렷한 김로빈(공격 비중 24%, 리그 31%)이 「고루」로 나왔다 — 비중 분포가 13~58% 로 촘촘하다) */
export const REB_LEAN_LOW = 33
export const REB_LEAN_HIGH = 67

export type StyleInput = {
  pid: string; gp: number
  oreb: number; dreb: number; stl: number; blk: number; ast: number
  fga: number; lu_a: number; ds_a: number; md_a: number; fg3a: number
  /** 세컨드 찬스 득점 · 야투 득점 · 그중 어시스트 받은 야투 득점 (2026-12-09, leagueStats.ts) */
  sc_pts: number; fg_pts: number; ast_pts: number
  /** 속공 득점(2026-12-10, fastBreak.ts) — 없으면 0 */
  fb_pts?: number
}

/** 시즌 스탯 한 줄 → 플레이스타일 입력. 선수 카드와 시즌 리캡이 같이 쓴다 */
export const toStyleInput = (p: PlayerStat): StyleInput => ({
  pid: p.player_id, gp: p.gp, oreb: p.oreb, dreb: p.dreb, stl: p.stl, blk: p.blk, ast: p.ast,
  fga: p.fga, lu_a: p.lu_a ?? 0, ds_a: p.ds_a ?? 0, md_a: p.md_a ?? 0, fg3a: p.fg3a,
  sc_pts: p.sc_pts ?? 0, fg_pts: p.fg_pts ?? 0, ast_pts: p.ast_pts ?? 0, fb_pts: p.fb_pts ?? 0,
})

type ShotEv = { game: string; quarter: number | null; t: number; team: string | null; type: string }
type BlockEv = { game: string; quarter: number | null; t: number; team: string | null }

const ZONE_OF: Record<string, BlockZone> = { shot_layup: 'rim', shot_post: 'rim', shot_2p_mid: 'mid', shot_3p: 'three' }

/** 블록마다 가장 가까운 상대 놓친 슛의 위치. 짝이 없으면 그 블록은 센다(total)만 하고 위치는 모른다 */
export function pairBlockedShots(blocks: readonly BlockEv[], missed: readonly ShotEv[]): { total: number; zones: Record<BlockZone, number>; unknown: number } {
  const zones: Record<BlockZone, number> = { rim: 0, mid: 0, three: 0 }
  let unknown = 0
  for (const b of blocks) {
    let best: ShotEv | null = null
    for (const s of missed) {
      if (s.game !== b.game || (s.quarter ?? 0) !== (b.quarter ?? 0)) continue
      if (b.team && s.team === b.team) continue
      const d = Math.abs(s.t - b.t)
      if (d > BLOCK_PAIR_WINDOW) continue
      if (!best || d < Math.abs(best.t - b.t)) best = s
    }
    const z = best ? ZONE_OF[best.type] : undefined
    if (z) zones[z]++
    else unknown++
  }
  return { total: blocks.length, zones, unknown }
}

/** 모집단 안 백분위(0~100, 같은 값은 절반) */
function pctOf(values: readonly number[], v: number): number {
  if (values.length === 0) return 50
  let below = 0, equal = 0
  for (const x of values) { if (x < v) below++; else if (x === v) equal++ }
  return Math.round(((below + equal / 2) / values.length) * 100)
}

export type PlayStyle = {
  tags: StyleTag[]
  /** 「한눈에 보는 플레이스타일」 세 칸(2026-12-03 운영진) — 주 공격 옵션 · 리바운드 성향 · 수비 강점, 각각 가장 대표적인 하나 */
  headline: StyleTag[]
  /** 순위 모집단 인원(순위 자격 선수) · 이 선수가 그 안에 있나(출전일 부족이면 순위 대신 「자격 미달」) */
  pool_size: number
  ranked: boolean
  defense: {
    blk_per_day: number; blk_pct: number; blk_rank: number
    stl_per_day: number; stl_pct: number; stl_rank: number
    lean: 'rim' | 'perimeter' | 'balanced' | 'quiet'
    blocked: { total: number; zones: Record<BlockZone, number>; unknown: number }
    rim_share: number | null   // 위치를 아는 블록 중 림 비중(%)
  }
  rebound: {
    oreb_per_day: number; oreb_pct: number
    dreb_per_day: number; dreb_pct: number
    oreb_rank: number; dreb_rank: number
    oreb_share: number | null       // 내 리바운드 중 공격 리바(%)
    league_oreb_share: number | null
    lean: 'offense' | 'defense' | 'balanced' | null
  }
  offense: { lean: 'three' | 'rim' | 'mid' | 'mixed' | null; playmaker: boolean }
  /** 득점 방식(2026-12-09 운영진) — 세컨드 찬스 · 혼자 만든 득점 vs 패스 받은 득점 */
  scoring: {
    sc_per_day: number; sc_rank: number
    fb_per_day: number; fb_rank: number
    self_per_day: number; self_rank: number
    /** 내 야투 득점 중 패스 받은 득점(%) · 리그(순위 모집단) 평균 */
    ast_share: number | null
    league_ast_share: number | null
    lean: 'self' | 'assisted' | 'balanced' | null
  }
}

const per = (n: number, gp: number) => (gp > 0 ? +(n / gp).toFixed(1) : 0)

export function buildPlayStyle(
  pool: readonly StyleInput[],
  me: StyleInput,
  blocked: { total: number; zones: Record<BlockZone, number>; unknown: number },
): PlayStyle {
  const daily = (p: StyleInput, k: 'oreb' | 'dreb' | 'stl' | 'blk' | 'ast') => (p.gp > 0 ? p[k] / p.gp : 0)
  const pp = pool.length > 0 ? pool : [me]
  const pctFor = (k: 'oreb' | 'dreb' | 'stl' | 'blk' | 'ast') => pctOf(pp.map(p => daily(p, k)), daily(me, k))
  // 순위 = 하루 평균 큰 순, 공동 순위(1, 2, 2, 4)
  const rankFor = (k: 'oreb' | 'dreb' | 'stl' | 'blk') => { const v = daily(me, k); return 1 + pp.filter(p => daily(p, k) > v + 1e-9).length }
  const blk_pct = pctFor('blk'), stl_pct = pctFor('stl'), oreb_pct = pctFor('oreb'), dreb_pct = pctFor('dreb'), ast_pct = pctFor('ast')

  // ── 수비 ──
  const known = blocked.zones.rim + blocked.zones.mid + blocked.zones.three
  const rim_share = known > 0 ? Math.round((blocked.zones.rim / known) * 100) : null
  const defLean: PlayStyle['defense']['lean'] =
    blk_pct < 40 && stl_pct < 40 ? 'quiet'
      : blk_pct - stl_pct >= DEF_LEAN_GAP ? 'rim'
      : stl_pct - blk_pct >= DEF_LEAN_GAP ? 'perimeter'
      : 'balanced'

  // ── 리바운드 ──
  const myReb = me.oreb + me.dreb
  const lgO = pool.reduce((s, p) => s + p.oreb, 0), lgR = pool.reduce((s, p) => s + p.oreb + p.dreb, 0)
  const league_oreb_share = lgR > 0 ? Math.round((lgO / lgR) * 100) : null
  const oreb_share = myReb > 0 ? Math.round((me.oreb / myReb) * 100) : null
  const shares = pool.filter(p => p.oreb + p.dreb >= MIN_REB_FOR_LEAN).map(p => p.oreb / (p.oreb + p.dreb))
  const sharePct = myReb > 0 ? pctOf(shares, me.oreb / myReb) : null
  const rebLean: PlayStyle['rebound']['lean'] =
    myReb < MIN_REB_FOR_LEAN || sharePct == null || shares.length < 3 ? null
      : sharePct >= REB_LEAN_HIGH ? 'offense'
      : sharePct <= REB_LEAN_LOW ? 'defense'
      : 'balanced'

  // ── 공격 ──
  const fga = me.lu_a + me.ds_a + me.md_a + me.fg3a
  const share = (n: number) => (fga > 0 ? (n / fga) * 100 : 0)
  const offLean: PlayStyle['offense']['lean'] =
    fga < MIN_FGA_FOR_LEAN ? null
      : share(me.fg3a) >= 45 ? 'three'
      : share(me.lu_a + me.ds_a) >= 55 ? 'rim'
      : share(me.md_a) >= 40 ? 'mid'
      : 'mixed'
  const playmaker = ast_pct >= 80

  // ── 한 줄 태그 (공격 → 수비 → 리바운드 순) ──
  const tags: StyleTag[] = []
  const OFF_LABEL = { three: '3점 슈터', rim: '골밑 공략형', mid: '미드레인지 장인', mixed: '다양한 공격' } as const
  if (offLean) tags.push({ key: `off-${offLean}`, label: OFF_LABEL[offLean], side: 'offense' })
  if (playmaker) tags.push({ key: 'playmaker', label: '플레이메이커', side: 'offense' })
  if (blk_pct >= RIM_PROTECT_PCT && (rim_share == null || rim_share >= RIM_SHARE_MIN)) tags.push({ key: 'rim-protector', label: '림 프로텍터', side: 'defense' })
  else if (defLean === 'rim') tags.push({ key: 'def-rim', label: '골밑 수비형', side: 'defense' })
  if (defLean === 'perimeter' || (stl_pct >= 80 && defLean !== 'rim')) tags.push({ key: 'def-perimeter', label: '외곽 압박형', side: 'defense' })
  if (rebLean === 'offense') tags.push({ key: 'reb-off', label: '공격 리바운드 가담', side: 'rebound' })
  else if (rebLean === 'defense' && dreb_pct >= 50) tags.push({ key: 'reb-def', label: '수비 리바운드 마무리', side: 'rebound' })
  else if (oreb_pct >= 80 && dreb_pct >= 80) tags.push({ key: 'reb-all', label: '리바운드 장악', side: 'rebound' })

  // ── 한눈에 세 칸: 주 공격 옵션(시도 비중 1위) · 리바운드 성향 · 수비 강점 ──
  const headline: StyleTag[] = []
  if (fga > 0) {
    const zs: [string, number][] = [['레이업', me.lu_a], ['골밑슛', me.ds_a], ['미드레인지', me.md_a], ['3점슛', me.fg3a]]
    const [zl] = zs.reduce((a, b) => (b[1] > a[1] ? b : a))
    headline.push({ key: 'h-off', label: zl, side: 'offense' })
  }
  if (myReb > 0) {
    const rl = rebLean === 'offense' ? '공격 리바 적극' : rebLean === 'defense' ? '수비 리바 위주'
      : rebLean === 'balanced' ? '공·수 고루' : (oreb_share ?? 0) >= (league_oreb_share ?? 31) ? '공격 리바 적극' : '수비 리바 위주'
    headline.push({ key: 'h-reb', label: rl, side: 'rebound' })
  }
  if (me.blk + me.stl > 0) {
    const dl = blk_pct >= RIM_PROTECT_PCT && (rim_share == null || rim_share >= RIM_SHARE_MIN) ? '림 프로텍터'
      : blk_pct > stl_pct ? '블록' : '스틸'
    headline.push({ key: 'h-def', label: dl, side: 'defense' })
  }

  // ── 득점 방식: 세컨드 찬스 · 혼자 만든 득점 vs 패스 받은 득점 ──
  const selfPts = (p: StyleInput) => Math.max(0, p.fg_pts - p.ast_pts)
  const scDaily = (p: StyleInput) => (p.gp > 0 ? p.sc_pts / p.gp : 0)
  const fbDaily = (p: StyleInput) => (p.gp > 0 ? (p.fb_pts ?? 0) / p.gp : 0)
  const selfDaily = (p: StyleInput) => (p.gp > 0 ? selfPts(p) / p.gp : 0)
  const rankBy = (f: (p: StyleInput) => number) => { const v = f(me); return 1 + pp.filter(p => f(p) > v + 1e-9).length }
  const ast_share = me.fg_pts > 0 ? Math.round((me.ast_pts / me.fg_pts) * 100) : null
  const lgFg = pool.reduce((a, p) => a + p.fg_pts, 0), lgAst = pool.reduce((a, p) => a + p.ast_pts, 0)
  const league_ast_share = lgFg > 0 ? Math.round((lgAst / lgFg) * 100) : null
  const astShares = pool.filter(p => p.fga >= MIN_FGA_FOR_LEAN && p.fg_pts > 0).map(p => p.ast_pts / p.fg_pts)
  const astPct = me.fg_pts > 0 ? pctOf(astShares, me.ast_pts / me.fg_pts) : null
  const scoreLean: PlayStyle['scoring']['lean'] =
    me.fga < MIN_FGA_FOR_LEAN || astPct == null || astShares.length < 3 ? null
      : astPct >= REB_LEAN_HIGH ? 'assisted'
      : astPct <= REB_LEAN_LOW ? 'self'
      : 'balanced'

  return {
    scoring: {
      sc_per_day: per(me.sc_pts, me.gp), sc_rank: rankBy(scDaily),
      fb_per_day: per(me.fb_pts ?? 0, me.gp), fb_rank: rankBy(fbDaily),
      self_per_day: per(selfPts(me), me.gp), self_rank: rankBy(selfDaily),
      ast_share, league_ast_share, lean: scoreLean,
    },
    tags,
    headline,
    pool_size: pp.length,
    ranked: pool.some(p => p.pid === me.pid),
    defense: {
      blk_per_day: per(me.blk, me.gp), blk_pct, blk_rank: rankFor('blk'), stl_per_day: per(me.stl, me.gp), stl_pct, stl_rank: rankFor('stl'),
      lean: defLean, blocked, rim_share,
    },
    rebound: {
      oreb_per_day: per(me.oreb, me.gp), oreb_pct, oreb_rank: rankFor('oreb'), dreb_per_day: Math.max(0, +(per(me.oreb + me.dreb, me.gp) - per(me.oreb, me.gp)).toFixed(1)), /* 공+수 = 하루 평균 리바와 꼭 같게(2026-11-15) */ dreb_pct, dreb_rank: rankFor('dreb'),
      oreb_share, league_oreb_share, lean: rebLean,
    },
    offense: { lean: offLean, playmaker },
  }
}
