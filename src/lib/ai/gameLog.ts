// AI 분석 「조회 도구」 재료 (2026-11-29 운영진 — DB 통째 연결 대신 정해진 조회 다섯 개)
//
// 경기마다 선수 한 줄(BoxLine) + 그 선수가 뛴 쪽 팀. 마감된 정규전만(친선 제외 · 외부 팀 이벤트 제외).
//   득점 = scorePoints + isPlusOneFor(정본) · 팀 판정 = 이벤트 team_id → 경기 한정 배정 → 분기 소속 중 이 경기 두 팀(daily-boxscore 와 같은 원칙).
//   팀 이름 = 경기 날짜의 분기로 푼 정체성(teamIdentity) — 미라클은 분기마다 팀 이름이 바뀐다.
// 개인 정보 없음(이름·기록만). 리그 단위 캐시 — 경기·이벤트 수정 태그로 무효화.
import { unstable_cache } from 'next/cache'
import { createClient } from '@/lib/supabase/admin'
import { fetchAllPaged } from '@/lib/supabase/paged'
import { resolveTeamId } from '@/lib/league/teamScope'
import { loadIdentityResolver } from '@/lib/stats/teamIdentity'
import { gameDateRange } from '@/lib/league/currentQuarter'
import { loadLeagueQuarters } from '@/lib/league/loadQuarters'
import { fetchExternalTeamIds } from '@/lib/league/externalPlayers'
import { scorePoints, fetchScoringRules, isPlusOneFor, type GamePlusOne } from '@/lib/stats/scoring'
import { fastBreakIds } from '@/lib/stats/fastBreak'
import { emptyBoxLine, applyEventToBoxLine, isAssistEvent, addBoxLine, type BoxLine } from '@/lib/stats/boxLine'

export type LogGame = {
  id: string; date: string; slot: number | null
  home: string; away: string; homeName: string; awayName: string; hs: number; as: number
  /** 선수 id → [팀 id, 한 줄] */
  lines: Record<string, [string, BoxLine]>
}
export type GameLog = { games: LogGame[]; names: Record<string, string> }

async function build(leagueId: string): Promise<GameLog> {
  const sb = createClient()
  const [{ data: games, error }, resolver, rules, teamId, external, ql] = await Promise.all([
    sb.from('league_games')
      .select('id, date, slot_num, home_team_id, away_team_id, home_score, away_score, quarter_id, plus_one_player_id, plus_one_extra_ids, plus_one_quarters')
      .eq('league_id', leagueId).eq('is_complete', true).eq('is_exhibition', false)
      .not('home_team_id', 'is', null).not('away_team_id', 'is', null)
      .order('date').order('slot_num'),
    loadIdentityResolver(sb, leagueId),
    fetchScoringRules(sb, leagueId),
    resolveTeamId(leagueId),
    fetchExternalTeamIds(sb, leagueId),
    loadLeagueQuarters(sb, leagueId),
  ])
  if (error) throw new Error(error.message)
  if (!games?.length) return { games: [], names: {} }
  const ids = games.map(g => g.id as string)
  type Ev = { id: number | string; video_timestamp: number | null; league_game_id: string; league_player_id: string; related_player_id: string | null; team_id: string | null; type: string; result: string | null; quarter: number | null }
  const [events, gpRows, { data: mem }, { data: players }] = await Promise.all([
    fetchAllPaged<Ev>((f, t) => sb.from('league_game_events')
      .select('id, video_timestamp, league_game_id, league_player_id, related_player_id, team_id, type, result, quarter')
      .in('league_game_id', ids).not('league_player_id', 'is', null).order('id').range(f, t)),
    fetchAllPaged<{ league_game_id: string; league_player_id: string; team_id: string }>((f, t) => sb.from('league_game_players')
      .select('league_game_id, league_player_id, team_id').in('league_game_id', ids).order('id').range(f, t)),
    sb.from('league_player_quarters').select('league_player_id, quarter_id, team_id').eq('league_id', leagueId),
    sb.from('league_players').select('id, name, plus_one').eq('team_id', teamId),
  ])
  const plusOne = new Set((players ?? []).filter(p => p.plus_one).map(p => p.id as string))
  const names: Record<string, string> = {}
  for (const p of players ?? []) names[p.id as string] = p.name as string
  const gpTeam = new Map((gpRows ?? []).map(r => [`${r.league_game_id}:${r.league_player_id}`, r.team_id]))
  const qTeam = new Map((mem ?? []).filter(m => m.quarter_id).map(m => [`${m.quarter_id}:${m.league_player_id}`, m.team_id as string]))
  const qs = (ql.quarters ?? []) as unknown as { id: string; year: number; quarter: number; start_date: string | null; end_date: string | null; kind?: string | null }[]
  const ranges = qs.filter(q => q.kind !== 'tournament').map(q => ({ id: q.id, r: gameDateRange({ ...q, label: '' }) }))
  const qOf = (g: { date: unknown; quarter_id: unknown }) =>
    ranges.find(x => x.r && (g.date as string) >= x.r.from && (g.date as string) <= x.r.to)?.id ?? (g.quarter_id as string | null)
  const fb = fastBreakIds(events)

  const out = new Map<string, LogGame>()
  const gById = new Map(games.map(g => [g.id as string, g]))
  for (const g of games) {
    const qid = qOf(g)
    out.set(g.id as string, {
      id: g.id as string, date: g.date as string, slot: (g.slot_num as number | null) ?? null,
      home: g.home_team_id as string, away: g.away_team_id as string,
      homeName: resolver(g.home_team_id as string, qid)?.display_name ?? '팀',
      awayName: resolver(g.away_team_id as string, qid)?.display_name ?? '팀',
      hs: (g.home_score as number) ?? 0, as: (g.away_score as number) ?? 0, lines: {},
    })
  }
  const lineOf = (lg: LogGame, pid: string, tid: string) => (lg.lines[pid] ??= [tid, emptyBoxLine()])[1]
  for (const e of events) {
    const g = gById.get(e.league_game_id); const lg = out.get(e.league_game_id)
    if (!g || !lg) continue
    if (e.team_id && external.has(e.team_id)) continue
    const both = [lg.home, lg.away]
    const qid = qOf(g)
    const tid = [e.team_id, gpTeam.get(`${g.id}:${e.league_player_id}`), qid ? qTeam.get(`${qid}:${e.league_player_id}`) : undefined]
      .find(c => c && both.includes(c)) as string | undefined
    if (!tid) continue
    const pts = scorePoints(e.type, e.result, isPlusOneFor(e.league_player_id, g as GamePlusOne, plusOne, e.quarter ?? null), rules)
    applyEventToBoxLine(lineOf(lg, e.league_player_id, tid), e.type, e.result, pts, fb.has(String(e.id)))
    if (isAssistEvent(e.type, e.result, e.related_player_id)) lineOf(lg, e.related_player_id!, tid).ast++
  }
  return { games: [...out.values()], names }
}

export function getGameLog(leagueId: string): Promise<GameLog> {
  return unstable_cache(() => build(leagueId), ['ai-game-log', leagueId, 'v1'], {
    tags: [`league-${leagueId}`, `league-${leagueId}-games`, `league-${leagueId}-events`], revalidate: 3600,
  })()
}

// ── 도구 다섯 개 ─────────────────────────────────────────────
const norm = (x: string) => x.normalize('NFC').replace(/\s/g, '').toLowerCase()
const pct = (m: number, a: number) => (a > 0 ? `${Math.round((m / a) * 100)}%(${m}/${a})` : '-')
const per = (n: number, g: number) => (g > 0 ? Math.round((n / g) * 10) / 10 : 0)
type Range = { from?: string; to?: string }
const inRange = (d: string, r: Range) => (!r.from || d >= r.from) && (!r.to || d <= r.to)
const rangeLabel = (r: Range) => (r.from || r.to ? `${r.from ?? '처음'}~${r.to ?? '지금'}` : '시즌 전체(마감된 정규전)')

function findPlayer(log: GameLog, name: string): string | null {
  const n = norm(name || '')
  const all = Object.entries(log.names)
  return all.find(([, v]) => norm(v) === n)?.[0] ?? all.find(([, v]) => norm(v).includes(n) || n.includes(norm(v)))?.[0] ?? null
}
const sideWon = (g: LogGame, tid: string) => {
  const [my, op] = tid === g.home ? [g.hs, g.as] : [g.as, g.hs]
  return my > op ? 'W' : my < op ? 'L' : 'D'
}
type Agg = { n: number; w: number; l: number; d: number; s: BoxLine }
const agg = (): Agg => ({ n: 0, w: 0, l: 0, d: 0, s: emptyBoxLine() })
function addTo(a: Agg, g: LogGame, tid: string, line: BoxLine) {
  a.n++; addBoxLine(a.s, line)
  const r = sideWon(g, tid); if (r === 'W') a.w++; else if (r === 'L') a.l++; else a.d++
}
const statRows = (cols: Agg[]) => [
  ['경기 수', ...cols.map(c => `${c.n}경기`)],
  ['승패', ...cols.map(c => `${c.w}승 ${c.l}패${c.d ? ` ${c.d}무` : ''}`)],
  ['득점', ...cols.map(c => String(per(c.s.pts, c.n)))],
  ['리바운드', ...cols.map(c => String(per(c.s.reb, c.n)))],
  ['어시스트', ...cols.map(c => String(per(c.s.ast, c.n)))],
  ['스틸', ...cols.map(c => String(per(c.s.stl, c.n)))],
  ['블록', ...cols.map(c => String(per(c.s.blk, c.n)))],
  ['턴오버', ...cols.map(c => String(per(c.s.tov, c.n)))],
  ['야투', ...cols.map(c => pct(c.s.fgm, c.s.fga))],
  ['3점', ...cols.map(c => pct(c.s.fg3m, c.s.fg3a))],
]

export type ToolOut = { result: unknown; block?: Record<string, unknown> }

/** ① 선수 맞대결 — A 가 B 와 같은 팀일 때 / B 를 상대할 때 / B 가 안 뛴 경기 (경기당) */
function playerMatchup(log: GameLog, a: { player: string; other: string } & Range): ToolOut {
  const pa = findPlayer(log, a.player), pb = findPlayer(log, a.other)
  if (!pa || !pb) return { result: { error: `선수를 찾지 못함: ${!pa ? a.player : a.other}` } }
  const withB = agg(), vsB = agg(), noB = agg()
  for (const g of log.games) {
    if (!inRange(g.date, a)) continue
    const la = g.lines[pa]; if (!la) continue
    const lb = g.lines[pb]
    addTo(!lb ? noB : lb[0] === la[0] ? withB : vsB, g, la[0], la[1])
  }
  const A = log.names[pa], B = log.names[pb]
  const rows = statRows([withB, vsB, noB])
  return {
    result: { 기간: rangeLabel(a), 선수: A, 비교: B, 표: rows },
    block: { type: 'table', title: `${A} — ${B}와(과) 같은 팀 · 상대 · 없을 때 (경기당) · ${rangeLabel(a)}`, columns: ['항목', '같은 팀', `${B} 상대`, `${B} 없음`], rows },
  }
}

/** ② 선수 경기별 기록 — 날짜별 합계(최근 순) */
function playerGameLog(log: GameLog, a: { player: string; last_days?: number } & Range): ToolOut {
  const pid = findPlayer(log, a.player)
  if (!pid) return { result: { error: `선수를 찾지 못함: ${a.player}` } }
  const byDay = new Map<string, Agg>()
  for (const g of log.games) {
    if (!inRange(g.date, a)) continue
    const l = g.lines[pid]; if (!l) continue
    const d = byDay.get(g.date) ?? agg(); addTo(d, g, l[0], l[1]); byDay.set(g.date, d)
  }
  const days = [...byDay.entries()].sort((x, y) => y[0].localeCompare(x[0])).slice(0, Math.min(Math.max(a.last_days ?? 8, 1), 15))
  const rows = days.map(([d, x]) => [d.slice(5).replace('-', '/'), `${x.w}승 ${x.l}패`, String(x.s.pts), String(x.s.reb), String(x.s.ast), String(x.s.stl + x.s.blk), String(x.s.tov), pct(x.s.fgm, x.s.fga)])
  const name = log.names[pid]
  return {
    result: { 기간: rangeLabel(a), 선수: name, 날짜별_하루합계: rows },
    block: { type: 'table', title: `${name} 날짜별 기록(하루 합계, 최근 순) · ${rangeLabel(a)}`, columns: ['날짜', '승패', '득점', '리바', '어시', '스틸+블록', '턴오버', '야투'], rows },
  }
}

/** ③ 팀 맞대결 — 두 팀 이름(그 분기 이름)이 맞붙은 경기의 전적·팀 합계(경기당) */
function teamMatchup(log: GameLog, a: { team_a: string; team_b: string } & Range): ToolOut {
  const na = norm(a.team_a), nb = norm(a.team_b)
  const A = agg(), Bx = agg()
  for (const g of log.games) {
    if (!inRange(g.date, a)) continue
    const h = norm(g.homeName), w = norm(g.awayName)
    const aHome = h === na && w === nb, aAway = w === na && h === nb
    if (!aHome && !aAway) continue
    const [ta, tb] = aHome ? [g.home, g.away] : [g.away, g.home]
    const sum = (tid: string) => { const s = emptyBoxLine(); for (const [t, l] of Object.values(g.lines)) if (t === tid) addBoxLine(s, l); return s }
    addTo(A, g, ta, sum(ta)); addTo(Bx, g, tb, sum(tb))
  }
  if (!A.n) return { result: { error: `맞붙은 경기 없음: ${a.team_a} vs ${a.team_b}(${rangeLabel(a)}) — 팀 이름은 그 분기 이름` } }
  const rows = statRows([A, Bx])
  return {
    result: { 기간: rangeLabel(a), 팀: [a.team_a, a.team_b], 표: rows },
    block: { type: 'table', title: `${a.team_a} vs ${a.team_b} 맞대결 (경기당) · ${rangeLabel(a)}`, columns: ['항목', a.team_a, a.team_b], rows },
  }
}

const STAT: Record<string, { label: string; get: (s: BoxLine, n: number) => number | null; rate?: boolean }> = {
  points: { label: '득점', get: (s, n) => per(s.pts, n) }, rebounds: { label: '리바운드', get: (s, n) => per(s.reb, n) },
  assists: { label: '어시스트', get: (s, n) => per(s.ast, n) }, steals: { label: '스틸', get: (s, n) => per(s.stl, n) },
  blocks: { label: '블록', get: (s, n) => per(s.blk, n) }, turnovers: { label: '턴오버', get: (s, n) => per(s.tov, n) },
  fg_pct: { label: '야투율', get: s => (s.fga >= 10 ? Math.round((s.fgm / s.fga) * 1000) / 10 : null), rate: true },
  three_pct: { label: '3점률', get: s => (s.fg3a >= 10 ? Math.round((s.fg3m / s.fg3a) * 1000) / 10 : null), rate: true },
  ft_pct: { label: '자유투율', get: s => (s.fta >= 8 ? Math.round((s.ftm / s.fta) * 1000) / 10 : null), rate: true },
  threes_made: { label: '3점 성공', get: (s, n) => per(s.fg3m, n) },
}

/** ④ 기간별 순위 — 경기당(성공률은 최소 시도 이상만) */
function rankings(log: GameLog, a: { stat: string; ascending?: boolean; min_games?: number } & Range): ToolOut {
  const def = STAT[a.stat]
  if (!def) return { result: { error: `모르는 항목: ${a.stat}` } }
  const by = new Map<string, Agg>()
  for (const g of log.games) {
    if (!inRange(g.date, a)) continue
    for (const [pid, [tid, l]] of Object.entries(g.lines)) { const x = by.get(pid) ?? agg(); addTo(x, g, tid, l); by.set(pid, x) }
  }
  const minG = a.min_games ?? 3
  const list = [...by.entries()].filter(([, x]) => x.n >= minG)
    .map(([pid, x]) => ({ name: log.names[pid] ?? '?', n: x.n, v: def.get(x.s, x.n), s: x.s }))
    .filter(x => x.v != null && x.name !== '?')
    .sort((p, q) => (a.ascending ? p.v! - q.v! : q.v! - p.v!)).slice(0, 10)
  const detail = (s: BoxLine) => a.stat === 'fg_pct' ? `${s.fgm}/${s.fga}` : a.stat === 'three_pct' ? `${s.fg3m}/${s.fg3a}` : a.stat === 'ft_pct' ? `${s.ftm}/${s.fta}` : ''
  const rows = list.map((x, i) => [String(i + 1), x.name, `${x.v}${def.rate ? '%' : ''}`, def.rate ? detail(x.s) : `${x.n}경기`])
  const basis = `${def.rate ? '경기 수 3 이상 · 최소 시도 이상' : `경기당 · ${minG}경기 이상`}`
  return {
    result: { 기간: rangeLabel(a), 항목: def.label, 기준: basis, 순위: rows },
    block: { type: 'table', title: `${def.label} ${a.ascending ? '낮은' : '높은'} 순 · ${rangeLabel(a)} · ${basis}`, columns: ['순위', '선수', def.label, def.rate ? '성공/시도' : '경기'], rows },
  }
}

/** ⑤ 듀오 — 같은 팀으로 뛴 동료별 경기 수·승률 */
function duo(log: GameLog, a: { player: string; min_games?: number } & Range): ToolOut {
  const pid = findPlayer(log, a.player)
  if (!pid) return { result: { error: `선수를 찾지 못함: ${a.player}` } }
  const by = new Map<string, Agg>()
  for (const g of log.games) {
    if (!inRange(g.date, a)) continue
    const me = g.lines[pid]; if (!me) continue
    for (const [oid, [tid]] of Object.entries(g.lines)) {
      if (oid === pid || tid !== me[0]) continue
      const x = by.get(oid) ?? agg(); addTo(x, g, me[0], me[1]); by.set(oid, x)
    }
  }
  const minG = a.min_games ?? 3
  const list = [...by.entries()].filter(([o, x]) => x.n >= minG && log.names[o])
    .map(([o, x]) => ({ name: log.names[o], x, wr: Math.round((x.w / x.n) * 100) }))
    .sort((p, q) => q.wr - p.wr || q.x.n - p.x.n).slice(0, 10)
  const rows = list.map(({ name, x, wr }) => [name, `${x.n}경기`, `${x.w}승 ${x.l}패${x.d ? ` ${x.d}무` : ''}`, `${wr}%`, String(per(x.s.pts, x.n))])
  const me = log.names[pid]
  return {
    result: { 기간: rangeLabel(a), 선수: me, 기준: `같이 ${minG}경기 이상`, 동료별: rows },
    block: { type: 'table', title: `${me}와(과) 같은 팀일 때 · 동료별 승률 · ${rangeLabel(a)}`, columns: ['동료', '같이 뛴 경기', '승패', '승률', `${me} 득점`], rows },
  }
}

const RANGE_PROPS = {
  from: { type: 'STRING', description: '시작 날짜 YYYY-MM-DD (없으면 처음부터)' },
  to: { type: 'STRING', description: '끝 날짜 YYYY-MM-DD (없으면 지금까지)' },
}
export const TOOL_DECLARATIONS = [
  { name: 'player_matchup', description: '선수 A 의 경기당 기록을 선수 B 와 같은 팀일 때 · B 를 상대할 때 · B 가 안 뛴 경기로 나눠 비교', parameters: { type: 'OBJECT', properties: { player: { type: 'STRING' }, other: { type: 'STRING' }, ...RANGE_PROPS }, required: ['player', 'other'] } },
  { name: 'player_game_log', description: '선수의 날짜별(하루 합계) 기록, 최근 순. 흐름·부진·최근 폼 질문', parameters: { type: 'OBJECT', properties: { player: { type: 'STRING' }, last_days: { type: 'INTEGER', description: '최근 며칠(기본 8, 최대 15)' }, ...RANGE_PROPS }, required: ['player'] } },
  { name: 'team_matchup', description: '두 팀이 맞붙은 경기의 전적과 팀 경기당 기록. 팀 이름은 그 분기 이름', parameters: { type: 'OBJECT', properties: { team_a: { type: 'STRING' }, team_b: { type: 'STRING' }, ...RANGE_PROPS }, required: ['team_a', 'team_b'] } },
  { name: 'rankings', description: '기간별 선수 순위(경기당). stat: points·rebounds·assists·steals·blocks·turnovers·fg_pct·three_pct·ft_pct·threes_made', parameters: { type: 'OBJECT', properties: { stat: { type: 'STRING', enum: Object.keys(STAT) }, ascending: { type: 'BOOLEAN', description: '낮은 순이면 true' }, min_games: { type: 'INTEGER' }, ...RANGE_PROPS }, required: ['stat'] } },
  { name: 'duo', description: '선수가 같은 팀으로 뛴 동료별 경기 수·승률(누구와 뛸 때 잘 이기나)', parameters: { type: 'OBJECT', properties: { player: { type: 'STRING' }, min_games: { type: 'INTEGER' }, ...RANGE_PROPS }, required: ['player'] } },
]

export async function runTool(leagueId: string, name: string, args: Record<string, unknown>): Promise<ToolOut> {
  const log = await getGameLog(leagueId)
  const a = args as never
  switch (name) {
    case 'player_matchup': return playerMatchup(log, a)
    case 'player_game_log': return playerGameLog(log, a)
    case 'team_matchup': return teamMatchup(log, a)
    case 'rankings': return rankings(log, a)
    case 'duo': return duo(log, a)
    default: return { result: { error: `모르는 도구: ${name}` } }
  }
}

/** 질문 글만 보고 꼭 필요한 조회를 서버가 먼저 고른다(2026-11-29 — AI 가 도구를 안 부르고 「기록에 없음」이라 답했다) */
export async function presetTools(leagueId: string, question: string): Promise<{ name: string; args: Record<string, unknown> }[]> {
  const log = await getGameLog(leagueId)
  const q = norm(question)
  const found: { id: string; at: number; name: string }[] = []
  for (const [id, name] of Object.entries(log.names)) {
    const n = norm(name)
    if (n.length < 2) continue
    const at = q.indexOf(n)
    if (at >= 0 && !found.some(f => f.name === name)) found.push({ id, at, name })
  }
  found.sort((a, b) => a.at - b.at)
  const out: { name: string; args: Record<string, unknown> }[] = []
  if (found.length >= 2) {
    out.push({ name: 'player_matchup', args: { player: found[0].name, other: found[1].name } })
    if (/같이|팀동료|동료|호흡|궁합|한팀|같은팀/.test(question)) out.push({ name: 'duo', args: { player: found[0].name } })
    else if (/맞대결|상대|전적|vs|이겨|우위/i.test(question)) out.push({ name: 'player_matchup', args: { player: found[1].name, other: found[0].name } })
  } else if (found.length === 1) {
    if (/최근|흐름|폼|부진|요즘|경기별|날짜별/.test(question)) out.push({ name: 'player_game_log', args: { player: found[0].name } })
    if (/누구랑|누구와|같이|듀오|궁합|호흡/.test(question)) out.push({ name: 'duo', args: { player: found[0].name } })
  }
  return out
}
