// 시즌 리캡 계산 (2026-12-21 운영진) — 순수 함수만. 읽기는 loadRecap.ts.
//   · 합계·하루 평균·순위 자격은 정본(computeLeagueStats 행 · eligibility.ts)을 그대로 쓴다. 여기서 다시 세지 않는다.
//   · 경기 단위(승률 · 하루 최고 · 절친 · 라이벌)는 GameLog(마감된 정규전, 선수마다 한 줄)에서 센다.
import type { PlayerStat } from '@/types/league'
import type { GameLog, LogGame } from '@/lib/stats/gameLog'
import type { HighlightClip } from '@/lib/highlights/types'
import { classifyClutchKind } from '@/lib/highlights/clutchKind'
import { SHOT_TYPE_LABEL } from '@/lib/highlights/clip'
import type { BoxLine } from '@/lib/stats/boxLine'
import { addBoxLine, emptyBoxLine } from '@/lib/stats/boxLine'
import { competitionRank, meetsAttemptMin } from '@/lib/stats/eligibility'
import { doubleDoubleCategories, doubleDoubleKind } from '@/lib/stats/doubleDouble'
import type { RecapBest, RecapBuddy, RecapClutch, RecapClutchKind, RecapQuarter, RecapCompare, RecapMate, RecapMonth, RecapRecord, RecapRival, RecapTrait, RecapWinLoss } from './types'

const r1 = (n: number) => Math.round(n * 10) / 10
const pct = (w: number, l: number) => (w + l > 0 ? Math.round((w / (w + l)) * 100) : null)

type Result = 'w' | 'l' | 'd'
function resultOf(g: LogGame, tid: string): Result {
  const [my, op] = tid === g.home ? [g.hs, g.as] : [g.as, g.hs]
  return my > op ? 'w' : my < op ? 'l' : 'd'
}
type Tally = { n: number; w: number; l: number; d: number; s: BoxLine }
const tally = (): Tally => ({ n: 0, w: 0, l: 0, d: 0, s: emptyBoxLine() })
function add(t: Tally, g: LogGame, tid: string, line: BoxLine) { t.n++; t[resultOf(g, tid)]++; addBoxLine(t.s, line) }

export function yearGames(log: GameLog, year: number): LogGame[] {
  return log.games.filter(g => g.date.startsWith(`${year}-`))
}

/** 달마다 열린 날 · 나온 날, 가장 길게 이어서 나온 날 수 */
export function attendance(openDates: string[], myDates: ReadonlySet<string>): { months: RecapMonth[]; streak: number } {
  const open = [...new Set(openDates)].sort()
  const months: RecapMonth[] = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, played: 0, open: 0 }))
  let run = 0, streak = 0
  for (const d of open) {
    const m = months[Number(d.slice(5, 7)) - 1]
    m.open++
    if (myDates.has(d)) { m.played++; run++; streak = Math.max(streak, run) } else run = 0
  }
  return { months, streak }
}

export function recordOf(games: LogGame[], pid: string): { record: RecapRecord; games: number; bestMonth: { month: number; w: number; l: number; rate: number } | null } {
  const all = tally(); const by = new Map<number, Tally>()
  for (const g of games) {
    const me = g.lines[pid]; if (!me) continue
    add(all, g, me[0], me[1])
    const m = Number(g.date.slice(5, 7)); const t = by.get(m) ?? tally(); add(t, g, me[0], me[1]); by.set(m, t)
  }
  // 한두 경기만 뛴 달이 1위가 되지 않게 — 5경기 이상 뛴 달만
  const best = [...by.entries()].filter(([, t]) => t.n >= 5 && t.w + t.l > 0)
    .map(([month, t]) => ({ month, w: t.w, l: t.l, rate: pct(t.w, t.l) as number }))
    .sort((a, b) => b.rate - a.rate || b.w - a.w)[0] ?? null
  return { record: { w: all.w, l: all.l, d: all.d, rate: pct(all.w, all.l) }, games: all.n, bestMonth: best }
}

type Metric = { key: string; label: string; unit: string; lowBetter?: boolean; tip: string; value: (p: PlayerStat) => number | null }
const METRICS: Metric[] = [
  { key: 'ppg', label: '득점', unit: '점', tip: '받자마자 림을 한 번 더 보기', value: p => p.ppg },
  { key: 'rpg', label: '리바운드', unit: '개', tip: '슛이 뜨면 몸부터 대고 자리 잡기', value: p => p.rpg },
  { key: 'orpg', label: '공격 리바운드', unit: '개', tip: '슛이 뜨면 골밑으로 한 발 먼저 가기', value: p => p.orp },
  { key: 'drpg', label: '수비 리바운드', unit: '개', tip: '슛이 뜨면 몸부터 대고 자리 잡기', value: p => p.drp },
  { key: 'apg', label: '어시스트', unit: '개', tip: '수비가 몰리면 빈 동료 먼저 찾기', value: p => p.apg },
  { key: 'spg', label: '스틸', unit: '개', tip: '패스 길에 손 하나 더 뻗기', value: p => p.spg },
  { key: 'bpg', label: '블록', unit: '개', tip: '골밑 도움 수비 한 발 먼저 가기', value: p => p.bpg },
  { key: 'topg', label: '턴오버', unit: '개', lowBetter: true, tip: '급할수록 두 손으로 잡고 한 번 멈추기', value: p => p.topg },
  { key: 'fg_pct', label: '야투율', unit: '%', tip: '좋은 자리에서 던지는 슛 늘리기', value: p => (meetsAttemptMin(p, 'fg_pct') ? p.fg_pct : null) },
  { key: 'fg3_pct', label: '3점 성공률', unit: '%', tip: '발 맞추고 던지는 3점 고르기', value: p => (meetsAttemptMin(p, 'fg3_pct') ? p.fg3_pct : null) },
  { key: 'ft_pct', label: '자유투율', unit: '%', tip: '경기 전 자유투 다섯 개 던지기', value: p => (meetsAttemptMin(p, 'ft_pct') ? p.ft_pct : null) },
]
const REB_KEYS = ['rpg', 'orpg', 'drpg']
const COMPARE_KEYS = ['ppg', 'rpg', 'orpg', 'drpg', 'apg', 'spg', 'bpg', 'fg_pct', 'topg']

/** 리그 평균과 나 · 강점 셋 · 숙제 둘 — pool = 순위 자격(열린 날 30%)을 채운 선수들 */
export function compareToLeague(pool: PlayerStat[], pid: string): { compare: RecapCompare[]; strengths: RecapTrait[]; homework: RecapTrait[] } {
  const me = pool.find(p => p.player_id === pid)
  if (!me) return { compare: [], strengths: [], homework: [] }
  const rows = METRICS.flatMap(m => {
    const mine = m.value(me)
    const vals = pool.map(m.value).filter((v): v is number => v != null && Number.isFinite(v))
    if (mine == null || vals.length < 3) return []
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length
    const rank = competitionRank(pool, pid, m.value, !m.lowBetter)
    // 내 자리 0(맨 뒤) ~ 1(맨 앞) — 부문마다 단위가 달라 자리로 줄 세운다
    const seat = vals.length > 1 ? 1 - (rank - 1) / (vals.length - 1) : 0.5
    const better = m.lowBetter ? mine < avg : mine > avg
    return [{ m, mine, avg, vals, rank, total: vals.length, seat, better }]
  })
  const trait = (x: (typeof rows)[number]): RecapTrait => ({
    key: x.m.key, label: x.m.label, unit: x.m.unit, me: r1(x.mine), avg: r1(x.avg), rank: x.rank, total: x.total, tip: x.m.tip,
  })
  const sorted = [...rows].sort((a, b) => b.seat - a.seat)
  // 강점 = 앞에서 셋, 단 평균보다 못한 부문은 강점이라 부르지 않는다(하나는 남긴다)
  // 리바운드 셋(전체·공격·수비)은 순위가 가장 높은 하나만(2026-12-22 운영진) — 순위가 같으면 전체 먼저
  const rebs = rows.filter(x => REB_KEYS.includes(x.m.key)), topReb = [...rebs].sort((a, b) => a.rank - b.rank)[0]
  const strengths = sorted.filter(x => !rebs.includes(x) || x === topReb).slice(0, 3).filter((x, i) => i === 0 || x.better)
  const homework = sorted.filter(x => !strengths.includes(x) && (!rebs.includes(x) || (x.m.key === 'rpg' && !strengths.includes(topReb)))).reverse().filter(x => !x.better).slice(0, 2)
  return {
    compare: COMPARE_KEYS.flatMap(k => rows.filter(x => x.m.key === k)).map(x => ({
      key: x.m.key, label: x.m.label, unit: x.m.unit, me: r1(x.mine), avg: r1(x.avg),
      dots: x.vals.map(r1).sort((a, b) => a - b), rank: x.rank, total: x.total, lowBetter: !!x.m.lowBetter,
    })),
    strengths: strengths.map(trait), homework: homework.map(trait),
  }
}

/** 이긴 경기의 나 · 진 경기의 나(경기당) — 표본 10경기씩은 있어야 말한다 */
export function winLossOf(games: LogGame[], pid: string): RecapWinLoss | null {
  const W = tally(), L = tally()
  for (const g of games) {
    const me = g.lines[pid]; if (!me) continue
    const r = resultOf(g, me[0])
    if (r === 'w') add(W, g, me[0], me[1]); else if (r === 'l') add(L, g, me[0], me[1])
  }
  if (W.n < 10 || L.n < 10) return null
  const defs: [string, string, keyof BoxLine][] = [['pts', '득점', 'pts'], ['reb', '리바운드', 'reb'], ['ast', '어시스트', 'ast'], ['stl', '스틸', 'stl'], ['tov', '턴오버', 'tov']]
  const rows = defs.map(([key, label, k]) => ({ key, label, unit: key === 'pts' ? '점' : '개', win: r1(W.s[k] / W.n), loss: r1(L.s[k] / L.n) }))
  if (W.s.fga >= 20 && L.s.fga >= 20) rows.push({ key: 'fg', label: '야투율', unit: '%', win: Math.round((W.s.fgm / W.s.fga) * 100), loss: Math.round((L.s.fgm / L.s.fga) * 100) })
  // 얼마나 갈렸나 = 비율(득점은 원래 숫자가 커서 차이만 보면 늘 득점이 이긴다). 턴오버는 질 때 많은 것이 나쁜 쪽
  const gap = (x: (typeof rows)[number]) => (x.key === 'tov' ? x.loss / Math.max(0.3, x.win) : x.win / Math.max(0.3, x.loss)) - 1
  const order = rows.filter(x => Math.max(x.win, x.loss) >= 0.3 && gap(x) > 0.03).sort((a, b) => gap(b) - gap(a))
  const win = order.find(x => x.key !== 'tov') ?? null
  // 같은 이야기를 두 번 하지 않게 — 진 경기는 다른 부문으로
  const loss = order.find(x => x !== win) ?? null
  return { wins: W.n, losses: L.n, rows, winKey: win?.key ?? null, lossKey: loss?.key ?? null }
}

const BEST_DEFS: [keyof BoxLine, string, string][] = [
  ['pts', '득점', '점'], ['reb', '리바운드', '개'], ['ast', '어시스트', '개'],
  ['stl', '스틸', '개'], ['blk', '블록', '개'], ['fg3m', '3점 성공', '개'],
]
const DD_LABEL: Record<string, string> = { pts: '득점', reb: '리바운드', ast: '어시스트', stl: '스틸', blk: '블록' }

function dayLines(games: LogGame[], pid: string): Map<string, BoxLine> {
  const by = new Map<string, BoxLine>()
  for (const g of games) {
    const me = g.lines[pid]; if (!me) continue
    const s = by.get(g.date) ?? emptyBoxLine(); addBoxLine(s, me[1]); by.set(g.date, s)
  }
  return by
}

/** 올해 리그의 모든 하루 기록 — 부문마다 큰 값부터. 한 선수의 여러 날도 각각 센다(「리그 몇 번째 기록」용, 2026-12-22 운영진) */
export function leagueDayValues(games: LogGame[], ids: string[]): ReadonlyMap<string, number[]> {
  const days = ids.flatMap(id => [...dayLines(games, id).values()])
  return new Map(BEST_DEFS.map(([k]) => [k, days.map(s => s[k]).filter(v => v > 0).sort((a, b) => b - a)]))
}

/** 최고의 하루(하루 합계) + 트리플더블 한 날들 */
export function bestDays(games: LogGame[], pid: string, league: ReadonlyMap<string, number[]>) {
  const days = [...dayLines(games, pid).entries()].sort((a, b) => a[0].localeCompare(b[0]))
  const bests: RecapBest[] = BEST_DEFS.flatMap(([k, label, unit]) => {
    let top: { date: string; v: number } | null = null
    // 같은 값이면 가장 최근 날
    for (const [date, s] of days) if (s[k] > 0 && (!top || s[k] >= top.v)) top = { date, v: s[k] }
    if (!top) return []
    const { v, date } = top
    return [{ key: k, label, unit, value: v, date, rank: 1 + (league.get(k) ?? []).filter(x => x > v).length }]
  })
  const tripleDoubles = days.filter(([, s]) => doubleDoubleKind(s) === 'TD').map(([date, s]) => ({
    date, parts: doubleDoubleCategories(s).map(c => ({ label: DD_LABEL[c], value: s[c] })),
  }))
  const kinds = new Map<string, number>()
  for (const [, s] of days) {
    const cats = doubleDoubleCategories(s)
    if (cats.length === 2) { const k = cats.map(c => DD_LABEL[c]).join(' + '); kinds.set(k, (kinds.get(k) ?? 0) + 1) }
  }
  return { bests, tripleDoubles, ddKinds: [...kinds.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n) }
}

type Who = { name: string; photo_url: string | null }
const mate = (id: string, who: Who, t: Tally): RecapMate => ({ id, name: who.name, photo_url: who.photo_url, games: t.n, w: t.w, l: t.l, d: t.d, rate: pct(t.w, t.l) })

/** 절친(패스를 가장 많이 주고받은 동료) · 승리 요정(같이 뛰면 승률이 가장 높은 동료) */
export function buddies(
  games: LogGame[], pid: string, people: ReadonlyMap<string, Who>,
  passes: ReadonlyMap<string, { given: number; taken: number; givenPts: number; takenPts: number }>,
): { buddy: RecapBuddy | null; maker: RecapBuddy | null; charm: RecapMate | null; five: { id: string; name: string }[] } {
  const by = new Map<string, Tally>(); let mine = 0
  for (const g of games) {
    const me = g.lines[pid]; if (!me) continue
    mine++
    for (const [oid, [tid]] of Object.entries(g.lines)) {
      if (oid === pid || tid !== me[0] || !people.has(oid)) continue
      const t = by.get(oid) ?? tally(); add(t, g, me[0], me[1]); by.set(oid, t)
    }
  }
  const known = [...passes.entries()].filter(([id, x]) => people.has(id) && by.has(id) && x.given + x.taken > 0)
  const full = ([id, x]: (typeof known)[number]): RecapBuddy => ({ ...mate(id, people.get(id)!, by.get(id)!), ...x })
  const top = [...known]
    .sort((a, b) => (b[1].given + b[1].taken) - (a[1].given + a[1].taken) || (by.get(b[0])!.n - by.get(a[0])!.n))[0]
  const buddy = top ? full(top) : null
  const feed = known.filter(([, x]) => x.takenPts > 0).sort((a, b) => b[1].takenPts - a[1].takenPts || b[1].taken - a[1].taken || (a[0] === buddy?.id ? -1 : b[0] === buddy?.id ? 1 : 0))[0]
  const need = Math.max(8, Math.ceil(mine * 0.15))
  // 평소 승률보다 높을 때만 「승리 요정」이다
  const usual = recordOf(games, pid).record
  const base = usual.w + usual.l > 0 ? usual.w / (usual.w + usual.l) : 0
  const best = [...by.entries()].filter(([, t]) => t.n >= need && t.w + t.l > 0 && t.w / (t.w + t.l) > base)
    .sort((a, b) => b[1].w / (b[1].w + b[1].l) - a[1].w / (a[1].w + a[1].l) || b[1].n - a[1].n)[0]
  // 나와 함께 가장 많이 이긴 네 명 — 승률 장의 「우리 다섯 명」 그림
  const five = [...by.entries()].sort((a, b) => b[1].w - a[1].w || b[1].n - a[1].n).slice(0, 4).map(([id]) => ({ id, name: people.get(id)!.name }))
  return { five, buddy, maker: feed ? full(feed) : null, charm: best ? mate(best[0], people.get(best[0])!, best[1]) : null }
}

/** 맞대결이 얼마나 팽팽했나 — 승과 패가 똑같으면(무승부) 다른 이유보다 앞서게 크게, 승률 45~55% 면 조금(2026-12-23 운영진 「무승부인 경우를 더 높게」) */
const tightness = (t: Tally) => {
  if (t.w + t.l === 0) return 0
  return t.w === t.l ? 1 : Math.abs(t.w / (t.w + t.l) - 0.5) <= 0.05 ? 0.15 : 0
}

/** 라이벌 한 명 — 자주 맞붙은 상대 가운데, 나를 만나면 기록·승률이 가장 오르거나 전적이 팽팽한 선수 */
export function pickRival(games: LogGame[], pid: string, people: ReadonlyMap<string, Who>): RecapRival | null {
  const vs = new Map<string, Tally>(), mine = new Map<string, Tally>(), other = new Map<string, Tally>()
  for (const g of games) {
    const me = g.lines[pid]
    for (const [oid, [tid, line]] of Object.entries(g.lines)) {
      if (oid === pid || !people.has(oid)) continue
      const facing = !!me && me[0] !== tid
      const m = facing ? vs : other
      const t = m.get(oid) ?? tally(); add(t, g, tid, line); m.set(oid, t)
      if (facing) { const x = mine.get(oid) ?? tally(); add(x, g, me[0], me[1]); mine.set(oid, x) }
    }
  }
  const faced = [...vs.entries()].sort((a, b) => b[1].n - a[1].n)
  if (!faced.length || faced[0][1].n < 3) return null
  // 「맞대결이 많은 사람」 = 가장 많이 만난 상대의 절반 이상 만난 사람(최소 5경기)
  const need = Math.max(5, faced[0][1].n * 0.5)
  // 경기당 득점+리바운드+어시스트 — 화면에도 이 숫자를 그대로 보인다
  const prod = (t: Tally) => (t.s.pts + t.s.reb + t.s.ast) / t.n
  const wr = (t: Tally) => (t.w + t.l > 0 ? t.w / (t.w + t.l) : 0.5)
  const cand = faced.filter(([id, t]) => t.n >= need && (other.get(id)?.n ?? 0) >= 5).map(([id, t]) => {
    const o = other.get(id)!
    return { id, t, stat: (prod(t) - prod(o)) / Math.max(1, prod(o)), rate: wr(t) - wr(o) }
  })
  // 내가 많이 이기는 선수면 모든 상대의 승률이 내려간다 — 상대들 평균 변화를 빼야 「유독」 오른 사람이 보인다
  const usual = cand.length ? cand.reduce((s, c) => s + c.rate, 0) / cand.length : 0
  const best = cand
    .map(c => {
      // 나를 만나 승률이 떨어진 사람은 「강해진 상대」가 아니다(2026-12-24 운영진) — 화면에 보이는 반올림한 승률로 비교
      const o = other.get(c.id)!, fell = (pct(c.t.w, c.t.l) ?? 0) < (pct(o.w, o.l) ?? 0)
      return { ...c, fell, up: !fell && (c.stat > 0.05 || c.rate > 0.05), tight: tightness(c.t) }
    })
    // 승 = 패인 상대는 승률이 떨어졌어도 남긴다(무승부 우선)
    // 기록이든 승률이든 실제로 하나는 눈에 띄게(5% 넘게) 올랐거나, 전적이 팽팽해야 라이벌이다 · 적게 만난 상대는 우연이 커서 눌러 준다
    .filter(c => c.up || c.tight === 1 || (c.tight > 0 && !c.fell))
    .map(c => ({ ...c, score: (c.stat + (c.rate - usual) + c.tight) * (c.t.n / (c.t.n + 10)) }))
    .sort((a, b) => b.score - a.score || b.t.n - a.t.n)[0]
  const hot = best && best.score > 0 ? best : null
  const [id, t] = hot ? [hot.id, hot.t] : faced[0]
  const o = other.get(id)
  return {
    ...mate(id, people.get(id)!, mine.get(id)!),
    sumVsMe: r1(prod(t)), sumOther: o ? r1(prod(o)) : 0,
    rateVsMe: pct(t.w, t.l), rateOther: o ? pct(o.w, o.l) : null, hot: !!hot?.up,
  }
}

/** 종합 점수의 무게 — 득점·리바·어시만 더하면 수비 전문 선수의 좋은 분기가 안 보인다(2026-12-22 운영진: 스틸·블록 2배 · 어시스트 1.2배) */
export const DEFENSE_WEIGHT = 2
export const ASSIST_WEIGHT = 1.2
const quarterScore = (p: PlayerStat) => r1(p.ppg + p.rpg + p.apg * ASSIST_WEIGHT + (p.spg + p.bpg) * DEFENSE_WEIGHT)
const Q_TOPS: [string, (p: PlayerStat) => number][] = [['득점', p => p.ppg], ['리바운드', p => p.rpg], ['어시스트', p => p.apg], ['스틸', p => p.spg], ['블록', p => p.bpg]]
/** 한 분기의 나 — pool = 그 분기 순위 자격을 채운 선수들 */
export function quarterLine(label: string, me: PlayerStat, pool: PlayerStat[], team: string): RecapQuarter {
  const pid = me.player_id, ranked = pool.some(p => p.player_id === pid)
  return {
    label, team, gp: me.gp, pts: me.ppg, reb: me.rpg, ast: me.apg, stl: me.spg, blk: me.bpg, score: quarterScore(me),
    rank: ranked ? competitionRank(pool, pid, quarterScore, true) : null,
    tops: ranked ? Q_TOPS.filter(([, f]) => f(me) > 0).map(([l, f]) => ({ label: l, rank: competitionRank(pool, pid, f, true) })).filter(x => x.rank <= 5).sort((a, b) => a.rank - b.rank).slice(0, 4) : [],
  }
}

const KIND_ORDER: RecapClutchKind[] = ['winning', 'reversal', 'tie', 'dagger', 'chase']
/** 나의 클러치샷 — 판정은 하이라이트 로더의 is_clutch 그대로. counts = 뛴 사람마다 클러치샷 수(순위용) */
export function clutchOf(clips: HighlightClip[], games: LogGame[], pid: string, counts: ReadonlyMap<string, number>): RecapClutch {
  const by = new Map(games.map(g => [g.id, g]))
  const shots = clips.flatMap(c => {
    const g = by.get(c.game_id); if (!c.is_clutch || !g || !g.lines[pid]) return []
    const home = g.lines[pid][0] === g.home
    const hb = c.score_home_before ?? 0, ab = c.score_away_before ?? 0, ha = c.score_home_after ?? 0, aa = c.score_away_after ?? 0
    const base = classifyClutchKind(hb, ab, ha, aa, home)
    // 역전한 그 점수 그대로 끝났으면 위닝샷
    const kind: RecapClutchKind = base === 'reversal' && g.hs === ha && g.as === aa ? 'winning' : base
    const pair = (h: number, a: number): [number, number] => (home ? [h, a] : [a, h])
    return [{
      id: c.event_id, date: g.date, vs: home ? g.awayName : g.homeName, shot: (/^(ft_|free_throw)/.test(c.shot_type) ? '자유투' : SHOT_TYPE_LABEL[c.shot_type] ?? '득점') + (c.has_and_one ? ' + 앤드원' : ''), kind, gid: g.id,
      before: pair(hb, ab), after: pair(ha, aa), assist: c.assist_player_name ?? null,
    }]
  })
  const t = tally()
  for (const gid of new Set(shots.map(s => s.gid))) { const g = by.get(gid)!; t[resultOf(g, g.lines[pid][0])]++ }
  const mine = shots.length
  return {
    n: mine, players: counts.size, rank: 1 + [...counts.values()].filter(n => n > mine).length,
    record: { w: t.w, l: t.l, d: t.d, rate: pct(t.w, t.l) },
    kinds: KIND_ORDER.map(kind => ({ kind, n: shots.filter(s => s.kind === kind).length })).filter(k => k.n > 0),
    top: [...shots].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || b.date.localeCompare(a.date)).slice(0, 3)
      .map(s => ({ id: s.id, date: s.date, vs: s.vs, shot: s.shot, kind: s.kind, before: s.before, after: s.after, assist: s.assist })),
  }
}

const HEAD: Record<string, string> = {
  ppg: '득점을 책임진 해결사', rpg: '골밑을 지킨 리바운더', orpg: '한 번 더 기회를 만든 리바운더', drpg: '우리 골밑을 지킨 리바운더', apg: '동료를 살린 패서', spg: '패스 길을 끊은 도둑',
  bpg: '림을 지킨 수문장', topg: '공을 아낀 살림꾼', fg_pct: '던지면 들어가는 손끝', fg3_pct: '바깥에서 꽂는 슈터', ft_pct: '흔들림 없는 자유투',
}
/** 「2026 나의 한 줄」 */
export function headlineOf(x: { td: number; rate: number; days: number; strengths: RecapTrait[] }): string {
  if (x.td > 0) return '트리플더블의 주인공'
  if (x.days >= 10 && x.rate >= 1) return '한 번도 빠지지 않은 개근왕'
  if (x.strengths[0]) return HEAD[x.strengths[0].key] ?? '우리 팀의 든든한 한 명'
  return '코트를 함께 채운 동료'
}
