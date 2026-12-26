// 시즌 리캡 재료 읽기 + 캐시 (2026-12-21 운영진)
//   화면 한 번 = 캐시 읽기 1회(선수·해마다 한 항목). 비었을 때만 안쪽 재료(경기 로그 · 기간 스탯 · 이벤트 색인)를 읽는다.
import { unstable_cache } from 'next/cache'
import { createClient } from '@/lib/supabase/admin'
import { resolveTeamId } from '@/lib/league/teamScope'
import { getLeagueQuarters } from '@/lib/league/loadQuarters'
import { loadRegularTeamsInRange, monthOf, monthsBetween } from '@/lib/league/monthlyRoster'
import { getGameLog } from '@/lib/stats/gameLog'
import { loadPeriodStatsMany, quarterPeriod } from '@/lib/stats/playerTotals'
import { pickPlayerRow } from '@/lib/stats/playerPeriod'
import { getCachedLeagueEventIndex } from '@/lib/stats/leagueEventIndex'
import { fetchScoringRules, isPlusOneFor, scorePoints, type GamePlusOne } from '@/lib/stats/scoring'
import { competitionRank, leagueMinRounds, meetsAttemptMin } from '@/lib/stats/eligibility'
import { buildQuarterAwards, championMembers } from '@/lib/stats/awards'
import { computeQuarterStandings } from '@/lib/stats/quarterStandings'
import { loadIdentityResolver } from '@/lib/stats/teamIdentity'
import { LEAGUE_BASELINE } from '@/lib/stats/shootingBaseline'
import { FIELD_SHOT_TYPES } from '@/lib/stats/boxLine'
import type { LeagueEventRow } from '@/lib/stats/leagueEventsShared'
import { buildPlayStyle, pairBlockedShots, toStyleInput } from '@/lib/stats/playStyle'
import { buildHexRadar, toHexInput } from '@/lib/stats/hexRadar'
import { NBA_PINS, pinFirst } from '@/lib/stats/nbaPins'
import { matchNbaComps, nbaHeadshotUrl, shotMix } from '@/lib/stats/nbaComps'
import { positionGroupOf } from '@/lib/league/positionGroup'
import { SEASON_MVPS } from '@/lib/stats/seasonMvp'
import { loadClipsByEventIds, loadPlayerClipShared, loadPlayerHighlights } from '@/lib/highlights/loader'
import { getApprovedSession } from '@/lib/auth/guard'
import { isLeagueAdmin } from '@/lib/auth/leagueAdmin'
import { requireCeoSession } from '@/lib/auth/ceo'
import type { HighlightClip } from '@/lib/highlights/types'
import type { PlayerStat } from '@/types/league'
import { loadRecapGate } from './gate'
import { attendance, bestDays, buddies, clutchOf, quarterLine, compareToLeague, headlineOf, leagueDayValues, pickRival, recordOf, winLossOf, yearGames } from './compute'
import { RECAP_HEADLINES } from './headlines'
import { pickRecapClips } from './clips'
import type { RecapData } from './types'

/** 리캡을 볼 수 있는가 — pid = 내 선수 id(CEO 는 없을 수 있다), staff = 다른 선수로 미리 보기 가능, open = 회원에게 열렸는가 */
export async function recapAccess(leagueId: string): Promise<{ ok: boolean; staff: boolean; open: boolean; pid: string | null }> {
  const [ceo, admin, me] = await Promise.all([requireCeoSession(), isLeagueAdmin(leagueId), getApprovedSession(leagueId)])
  const staff = !!ceo || admin
  const open = !!me && (await loadRecapGate(leagueId)).open
  return { ok: staff || open, staff, open, pid: me?.pid ?? null }
}

/** 그 해 한 경기라도 뛴 선수 id — 운영진 「다른 선수 보기」 목록용 */
export async function playedInYear(leagueId: string, year: number): Promise<Set<string>> {
  return new Set(yearGames(await getGameLog(leagueId), year).flatMap(g => Object.keys(g.lines)))
}

type Player = { id: string; name: string; position: string | null; photo_url: string | null; is_guest: boolean | null; plus_one: boolean | null; pinned_event_ids: string[] | null }

/** 모든 회원의 리캡이 나눠 쓰는 재료 — 리그 경기 기록은 여기서 한 번만 읽는다(2026-12-22 「로딩이 길다」) */
async function loadBase(leagueId: string, year: number) {
  const sb = createClient()
  const teamId = await resolveTeamId(leagueId)
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  const statsP = getLeagueQuarters(leagueId).then(async ({ quarters }) => {
    const qs = (quarters ?? []).filter(q => q.kind !== 'tournament' && q.year === year && q.start_date && q.start_date <= today)
      .sort((a, b) => a.quarter - b.quarter)
    const [season, ...qStats] = await loadPeriodStatsMany(leagueId, [
      { from: `${year}-01-01`, to: `${year}-12-31` },
      ...qs.map(q => quarterPeriod({ id: q.id, start_date: q.start_date ?? null, end_date: q.end_date ?? null })),
    ])
    return { qs, season, qStats }
  })
  const [log, index, stats, players, rules, plusGames, clipShared, marks] = await Promise.all([
    getGameLog(leagueId),
    getCachedLeagueEventIndex(leagueId),
    statsP,
    // ⚠ 선수는 팀 소유 — league_id 로 찾지 않는다(CLAUDE.md)
    sb.from('league_players').select('id, name, position, photo_url, is_guest, plus_one, pinned_event_ids').eq('team_id', teamId ?? '').then(r => {
      if (r.error) throw new Error(`recap: league_players 조회 실패 — ${r.error.message}`)
      return r.data as Player[]
    }),
    fetchScoringRules(sb, leagueId),
    // 절친과 만든 점수 — 어시스트 색인에는 점수가 없어 정본(scorePoints · isPlusOneFor)으로 매긴다
    sb.from('league_games').select('id, plus_one_player_id, plus_one_extra_ids, plus_one_quarters').eq('league_id', leagueId)
      .gte('date', `${year}-01-01`).lte('date', `${year}-12-31`).limit(1000).then(r => {
        if (r.error) throw new Error(`recap: league_games 조회 실패 — ${r.error.message}`)
        return new Map((r.data as Array<{ id: string } & GamePlusOne>).map(g => [g.id, g]))
      }),
    loadPlayerClipShared(sb, leagueId),
    sb.from('league_game_marks').select('league_game_event_id').eq('league_id', leagueId).not('league_game_event_id', 'is', null)
      .then(r => new Set((r.data ?? []).map(m => m.league_game_event_id as string))),
  ])
  const games = yearGames(log, year)
  const guests = new Set(players.filter(p => p.is_guest).map(p => p.id))
  const known = new Set(players.map(p => p.id))
  const playedIds = [...new Set(games.flatMap(g => Object.keys(g.lines)))].filter(id => known.has(id) && !guests.has(id))
  // 클러치 순위는 모든 회원의 클립이 있어야 매긴다 — 재료가 이미 있어 계산만 한다
  const inYear = new Set(games.map(g => g.id))
  const clips = new Map<string, HighlightClip[]>()
  for (const id of playedIds) clips.set(id, (await loadPlayerHighlights(sb, leagueId, id, clipShared))?.clips ?? [])
  const clutchCounts = new Map(playedIds.map(id => [id, clips.get(id)!.filter(c => c.is_clutch && inYear.has(c.game_id)).length]))
  const champs = games.length ? await loadChampions(leagueId, stats.qs, games[games.length - 1].date, today).catch(() => []) : []
  const [nextQ, regulars] = await Promise.all([loadNextQuarter(leagueId, year).catch(() => null), loadRegulars(leagueId, stats.qs)])
  return { teamId, nextQ, regulars, log, index, ...stats, players, rules, plusGames, marks, games, playedIds, clips, clutchCounts, champs, dayValues: leagueDayValues(games, playedIds), events: clipShared.events.filter(e => inYear.has(e.league_game_id)) }
}
/** 분기마다 정규 멤버의 팀 이름(선수 id → 팀) — 그 분기에 한 달이라도 정규였으면 그 팀(명단 「소속」과 같은 규칙) */
async function loadRegulars(leagueId: string, qs: Q[]): Promise<Map<string, string>[]> {
  const sb = createClient()
  const resolver = await loadIdentityResolver(sb, leagueId)
  return Promise.all(qs.map(async q => {
    const [{ data, error }, months] = await Promise.all([
      sb.from('league_player_quarters').select('league_player_id, team_id').eq('quarter_id', q.id).eq('is_regular', true).not('team_id', 'is', null),
      loadRegularTeamsInRange(sb, leagueId, monthOf(q.start_date), monthOf(q.end_date)),
    ])
    // 실패를 삼키면 정규 회원이 「비정규」로 굳는다
    if (error) throw new Error(`recap: league_player_quarters 조회 실패 — ${error.message}`)
    const ids = new Map([...(data ?? []).map(r => [r.league_player_id as string, r.team_id as string] as const), ...months])
    return new Map([...ids].flatMap(([id, t]) => { const name = resolver(t, q.id)?.display_name; return name ? [[id, name] as const] : [] }))
  }))
}
/** 비정규 회원도 그 분기 경기의 이만큼을 한 팀에서 뛰었으면 그 팀으로 부른다 */
const ONE_TEAM = 0.8
/** 다음 해 1분기에 팀이 정해진 정규 멤버(id → 그 분기 팀 이름). 드래프트를 「리그에 반영하기」 전이면 비어 있다 */
async function loadNextQuarter(leagueId: string, year: number): Promise<{ label: string; teams: Map<string, string> } | null> {
  const sb = createClient()
  const { quarters } = await getLeagueQuarters(leagueId)
  const q = (quarters ?? []).find(x => x.kind !== 'tournament' && x.year === year + 1 && x.quarter === 1)
  if (!q) return null
  const [resolver, { data }] = await Promise.all([
    loadIdentityResolver(sb, leagueId),
    sb.from('league_player_quarters').select('league_player_id, team_id').eq('quarter_id', q.id).eq('is_regular', true).not('team_id', 'is', null),
  ])
  const teams = new Map<string, string>()
  for (const r of data ?? []) { const name = resolver(r.team_id, q.id)?.display_name; if (name) teams.set(r.league_player_id, name) }
  return { label: `${String(year + 1).slice(2)}.1Q`, teams }
}
type Base = Awaited<ReturnType<typeof loadBase>>

// 같은 시각에 여러 명이 열거나 한꺼번에 미리 만들 때 재료를 나눠 쓴다. 기록을 고친 뒤 옛 재료를 쓰지 않게 곧 버린다(leagueEventsShared 와 같은 방식)
const baseShared = new Map<string, Promise<Base>>()
function getBase(leagueId: string, year: number): Promise<Base> {
  const key = `${leagueId}:${year}`, hit = baseShared.get(key)
  if (hit) return hit
  const p = loadBase(leagueId, year), drop = () => { if (baseShared.get(key) === p) baseShared.delete(key) }
  baseShared.set(key, p)
  p.then(() => { setTimeout(drop, 5_000) }, drop)
  return p
}

export async function buildRecap(leagueId: string, pid: string, year: number, given?: Base): Promise<RecapData | null> {
  const sb = createClient()
  const { teamId, index, qs, season, qStats, players, rules, plusGames, games, marks, ...base } = given ?? await getBase(leagueId, year)
  const self = players.find(p => p.id === pid)
  // 게스트는 리캡이 없다(2026-12-22 운영진)
  if (!self || self.is_guest || games.length === 0) return null

  const row = pickPlayerRow(season, pid) as PlayerStat | null
  if (!row || !row.gp) return null

  const through = games[games.length - 1].date
  const totalDays = season.total_rounds ?? 0
  const minDays = leagueMinRounds(totalDays, season.players)
  const pool = season.players.filter(p => p.gp >= minDays)
  const qualified = pool.some(p => p.player_id === pid)

  // 나온 날 = 경기 기록이 있는 날 + 출전 시간만 있는 날(정본 gp 와 같은 정의)
  const openDates = [...new Set(games.map(g => g.date))]
  const mine = new Set(games.filter(g => g.lines[pid]).map(g => g.date))
  if (mine.size < row.gp) {
    const { data } = await sb.from('league_player_minutes').select('league_games!inner(date, league_id)')
      .eq('league_player_id', pid).eq('league_games.league_id', leagueId).limit(1000)
    const open = new Set(openDates)
    for (const m of (data ?? []) as unknown as Array<{ league_games: { date: string } }>) if (open.has(m.league_games.date)) mine.add(m.league_games.date)
  }
  const att = attendance(openDates, mine)
  const rec = recordOf(games, pid)
  const cmp = qualified ? compareToLeague(pool, pid) : { compare: [], strengths: [], homework: [] }
  const { bests, tripleDoubles, ddKinds } = bestDays(games, pid, base.dayValues)

  // 절친·라이벌 후보 = 게스트가 아닌 선수
  const people = new Map(players.filter(p => !p.is_guest).map(p => [p.id, { name: p.name, photo_url: p.photo_url }]))
  const inYear = new Set(games.map(g => g.id))
  const plusOne = new Set(players.filter(p => p.plus_one).map(p => p.id))
  const passes = new Map<string, { given: number; taken: number; givenPts: number; takenPts: number }>()
  for (const s of index.duoShotsOf(pid)) {
    if (!inYear.has(s.gameId)) continue
    const other = s.scorer === pid ? s.assister : s.scorer
    const x = passes.get(other) ?? { given: 0, taken: 0, givenPts: 0, takenPts: 0 }
    const pts = scorePoints(s.type, 'made', isPlusOneFor(s.scorer, plusGames.get(s.gameId), plusOne, s.quarter), rules)
    if (s.assister === pid) { x.given++; x.givenPts += pts } else { x.taken++; x.takenPts += pts }
    passes.set(other, x)
  }
  const { buddy, maker, charm, five } = buddies(games, pid, people, passes)
  const rival = pickRival(games, pid, people)
  const nextTeam = base.nextQ?.teams.get(pid)
  const next: RecapData['next'] = base.nextQ && nextTeam ? {
    label: base.nextQ.label, mine: nextTeam,
    teams: Object.fromEntries([buddy, maker, charm, rival].flatMap(x => { const t = x && base.nextQ!.teams.get(x.id); return t ? [[x.id, t]] : [] })),
  } : null

  // 분기 흐름 · 분기마다 뛴 팀(가장 많이 뛴 팀 이름)
  // 리캡은 한 해 안의 이야기라 분기 앞에 연도를 붙이지 않는다(2026-12-21 운영진)
  const label = (q: { quarter: number }) => `${q.quarter}Q`
  const flow: RecapData['quarters'] = []
  const awards: RecapData['awards'] = []
  for (const m of (teamId ? SEASON_MVPS[teamId] ?? [] : [])) if (m.year === year && m.player_id === pid) awards.push({ label: `${year}`, title: '시즌 MVP' })
  const topOf = (st: (typeof qStats)[number], name: string, scope: string) => {
    for (const g of buildQuarterAwards(st.players ?? [], st.total_rounds ?? 0, scope).groups) {
      if (g.key !== 'record') continue
      for (const a of g.awards) if (a.entries.some(e => e.player_id === pid && e.rank === 1)) awards.push({ label: name, title: a.title })
    }
  }
  topOf(season, '시즌', '시즌')
  qs.forEach((q, i) => {
    const st = qStats[i]
    const r = st ? pickPlayerRow(st, pid) as PlayerStat | null : null
    if (!r?.gp) return
    const qMin = leagueMinRounds(st.total_rounds ?? 0, st.players)
    topOf(st, label(q), '분기')
    if ((st.total_rounds ?? 0) > 0 && r.gp >= (st.total_rounds ?? 0)) awards.push({ label: label(q), title: '개근상' })
    const n = new Map<string, number>()
    for (const g of games) {
      if (g.date < (q.start_date ?? '') || g.date > (q.end_date ?? '9999')) continue
      const me = g.lines[pid]; if (!me) continue
      const name = me[0] === g.home ? g.homeName : g.awayName
      n.set(name, (n.get(name) ?? 0) + 1)
    }
    const top = [...n.entries()].sort((a, b) => b[1] - a[1])[0]
    const all = [...n.values()].reduce((a, b) => a + b, 0)
    const team = base.regulars[i].get(pid) ?? (top && top[1] / all >= ONE_TEAM ? top[0] : '비정규')
    flow.push(quarterLine(label(q), r, st.players.filter(p => p.gp >= qMin), team))
  })
  // 가장 여러 날 뛴 팀 — 하루에 두 팀에서 뛰었으면 두 팀 모두 하루로 친다
  const byTeam = new Map<string, { days: Set<string>; games: number }>()
  for (const g of games) {
    const me = g.lines[pid]; if (!me) continue
    const name = me[0] === g.home ? g.homeName : g.awayName
    const x = byTeam.get(name) ?? { days: new Set<string>(), games: 0 }
    x.days.add(g.date); x.games++; byTeam.set(name, x)
  }
  const main = [...byTeam.entries()].sort((a, b) => b[1].days.size - a[1].days.size || b[1].games - a[1].games)[0]
  const totalRanks: RecapData['totalRanks'] = {}
  for (const k of ['pts', 'reb', 'ast', 'stl', 'blk', 'fgm', 'fg3m', 'ftm'] as const) if (row[k] > 0 && season.players.some(p => p.player_id === pid)) totalRanks[k] = competitionRank(season.players, pid, p => p[k], true)
  const dd: RecapData['dd'] = {
    mine: row.dd2 ?? 0, rank: season.players.some(p => p.player_id === pid) ? competitionRank(season.players, pid, p => p.dd2 ?? 0, true) : 0,
    kinds: ddKinds,
    leagueDd: season.players.reduce((s, p) => s + (p.dd2 ?? 0), 0), leagueDays: season.players.reduce((s, p) => s + p.gp, 0),
    doers: season.players.filter(p => (p.dd2 ?? 0) > 0).length, players: season.players.filter(p => p.gp > 0).length,
  }
  const bestQ = flow.length >= 2 ? [...flow].filter(f => f.gp >= 3).sort((a, b) => b.score - a.score)[0] : null

  const rings: RecapData['rings'] = base.champs.flatMap(c => {
    const win = c.teams.find(t => championMembers(t.team_id, c.months, c.quarterRows, c.monthRows).includes(pid))
    return win ? [{ label: `${c.quarter}Q`, team: win.name }] : []
  })
  const allClips = base.clips.get(pid) ?? []
  const clips = await pickClips(leagueId, allClips, year, self.pinned_event_ids ?? [], marks)

  // 득점 · 수비 방식, 닮은 NBA 선수 — 선수 카드 「플레이스타일」과 같은 정본(기간만 올해 전체)
  const poolOrMe = pool.length ? pool : [row]
  const ev = (e: LeagueEventRow) => ({ game: e.league_game_id, quarter: e.quarter, t: Number(e.video_timestamp), team: e.team_id, type: e.type })
  const blocks = base.events.filter(e => e.type === 'block' && e.league_player_id === pid && e.video_timestamp != null).map(ev)
  const blockGames = new Set(blocks.map(b => b.game)), shotTypes = new Set<string>(FIELD_SHOT_TYPES)
  const blocked = pairBlockedShots(blocks, base.events.filter(e => blockGames.has(e.league_game_id) && e.result === 'missed' && shotTypes.has(e.type) && e.video_timestamp != null).map(ev))
  blocked.unknown += Math.max(0, row.blk - blocked.total)
  blocked.total = Math.max(blocked.total, row.blk)
  const style = buildPlayStyle(poolOrMe.map(toStyleInput), toStyleInput(row), blocked)
  // 닮은꼴은 출전일이 모자라도 보여 준다(2026-12-25 운영진 — 리캡을 여는 사람은 관심이 많다): 자격자들 사이에 나를 끼워 자리를 잰다
  const radar = buildHexRadar((qualified ? pool : [...pool, row]).map(toHexInput), toHexInput(row))
  const nba: RecapData['nba'] = pinFirst(matchNbaComps(radar.axes.map(a => a.value), Infinity, undefined, shotMix([row.lu_a, row.ds_a, row.md_a, row.fg3a]), positionGroupOf(self.position)), NBA_PINS[pid]).slice(0, 3)
    .map(m => ({
      name: m.comp.name, team: m.comp.team, color: m.comp.color, legend: m.comp.legend, role: m.comp.role, photo: nbaHeadshotUrl(m.comp.name),
      strengths: m.strengths, shot: m.shotStyle,
    }))

  const zone = (m: number, a: number) => ({ m, a, fg_pct: a > 0 ? Math.round((m / a) * 100) : 0 })
  const zAvg = (k: 'ds' | 'lu' | 'md' | 'fg3', fallback: number) => {
    let m = 0, a = 0
    for (const p of season.players) { m += p[`${k}${k === 'fg3' ? '' : '_'}m` as keyof PlayerStat] as number ?? 0; a += p[`${k}${k === 'fg3' ? '' : '_'}a` as keyof PlayerStat] as number ?? 0 }
    return a >= 20 ? Math.round((m / a) * 100) : fallback
  }
  // 구역 순위 — 3점은 정본 최소 시도(하루 2개), 나머지 구역은 하루 1개. 몇 개 안 던지고 1위가 되지 않게(2026-12-24 운영진)
  const zRank = (m: (p: PlayerStat) => number, a: (p: PlayerStat) => number, need: (p: PlayerStat) => boolean) => ({
    pct: competitionRank(pool, pid, p => (need(p) && a(p) > 0 ? m(p) / a(p) : null), true),
    made: m(row) > 0 ? competitionRank(season.players, pid, m, true) : 0,
  })
  // 동호회 전체 — 선수 줄(정본)을 게스트까지 더한다. 리그에 나온 사람 수 = 한 경기라도 뛴 사람
  const everyone = [...season.players, ...(season.guests ?? [])]
  const sumOf = (k: 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'fg3m') => everyone.reduce((s, p) => s + p[k], 0)
  const joinedDays = Math.max(row.gp, row.rounds_since_join ?? totalDays)
  return {
    year, through,
    player: { id: pid, name: self.name, position: self.position, photo_url: self.photo_url },
    club: {
      games: games.length, days: totalDays,
      members: season.players.filter(p => p.gp > 0).length, guests: (season.guests ?? []).filter(p => p.gp > 0).length,
      pts: sumOf('pts'), reb: sumOf('reb'), ast: sumOf('ast'), stl: sumOf('stl'), blk: sumOf('blk'), fg3m: sumOf('fg3m'),
    },
    days: row.gp, daysRank: season.players.some(p => p.player_id === pid) ? competitionRank(season.players, pid, p => p.gp, true) : 0, totalDays, joinedDays, games: rec.games, qualified, minDays,
    months: att.months, streak: att.streak, record: rec.record, bestMonth: rec.bestMonth,
    mainTeam: main ? { name: main[0], days: main[1].days.size, games: main[1].games } : null, totalRanks,
    totals: { pts: row.pts, reb: row.reb, ast: row.ast, stl: row.stl, blk: row.blk, fgm: row.fgm, fg3m: row.fg3m, ftm: row.ftm, tov: row.tov },
    tovPerDay: row.topg,
    ...cmp, winLoss: winLossOf(games, pid),
    zones: { post: zone(row.ds_m, row.ds_a), layup: zone(row.lu_m, row.lu_a), mid: zone(row.md_m, row.md_a), three: zone(row.fg3m, row.fg3a) },
    zoneAvg: {
      post: zAvg('ds', LEAGUE_BASELINE.zone.post), layup: zAvg('lu', LEAGUE_BASELINE.zone.layup),
      mid: zAvg('md', LEAGUE_BASELINE.zone.mid), three: zAvg('fg3', LEAGUE_BASELINE.zone.three),
    },
    zoneRanks: {
      post: zRank(p => p.ds_m, p => p.ds_a, p => p.ds_a >= p.gp), layup: zRank(p => p.lu_m, p => p.lu_a, p => p.lu_a >= p.gp),
      mid: zRank(p => p.md_m, p => p.md_a, p => p.md_a >= p.gp), three: zRank(p => p.fg3m, p => p.fg3a, p => meetsAttemptMin(p, 'fg3_pct')),
    },
    bests, dd, tripleDoubles, leagueTd: season.players.reduce((s, p) => s + (p.td3 ?? 0), 0),
    five, buddy, maker, charm: charm && charm.id !== buddy?.id && charm.id !== maker?.id ? charm : null, rival, next,
    quarters: flow, bestQuarter: bestQ?.label ?? null,
    style, nba, clutch: clutchOf(allClips, games, pid, base.clutchCounts),
    clips: clips.picked, clipTotal: clips.total, awards, rings,
    headline: RECAP_HEADLINES[year]?.[pid] ?? headlineOf({ td: tripleDoubles.length, rate: totalDays > 0 ? row.gp / totalDays : 0, days: row.gp, strengths: cmp.strengths }),
  }
}

type Q = { id: string; year: number; quarter: number; start_date?: string | null; end_date?: string | null }
/** 분기 우승 팀과 그 분기 소속 — 두 달 이상 우승 팀 정규면 반지(어워즈와 같은 규칙). 끝난 분기 + 남은 경기일이 없는 분기 */
async function loadChampions(leagueId: string, qs: Q[], through: string, today: string) {
  const sb = createClient()
  const resolver = await loadIdentityResolver(sb, leagueId)
  const out = await Promise.all(qs.map(async q => {
    if (!q.start_date || !q.end_date) return null
    if (q.end_date >= today) {
      const { data } = await sb.from('league_schedule_dates').select('date').eq('league_id', leagueId)
        .gt('date', through).lte('date', q.end_date).limit(1)
      if ((data ?? []).length > 0 || through < q.start_date) return null
    }
    const months = monthsBetween(q.start_date, q.end_date)
    const [st, { data: qr }, { data: mr }] = await Promise.all([
      computeQuarterStandings(sb, leagueId, q.end_date, resolver),
      sb.from('league_player_quarters').select('league_player_id, team_id, is_regular').eq('quarter_id', q.id),
      sb.from('league_player_months').select('league_player_id, month, team_id, is_regular').eq('league_id', leagueId).in('month', months),
    ])
    return { quarter: q.quarter, months, teams: (st?.teams ?? []).filter(t => t.rank === 1), quarterRows: qr ?? [], monthRows: mr ?? [] }
  }))
  return out.filter((x): x is NonNullable<typeof x> => !!x)
}

async function pickClips(leagueId: string, clips: HighlightClip[], year: number, pins: string[], marks: ReadonlySet<string>) {
  const mine = clips.filter(c => (c.game_day ?? '').startsWith(`${year}-`))
  // 베스트샷 핀은 내가 어시스트한 장면일 수도 있다 — 내 슛 목록에 없으면 따로 읽는다
  const have = new Set(mine.map(c => c.event_id))
  const extraIds = pins.filter(id => !have.has(id))
  const extra: HighlightClip[] = extraIds.length ? await loadClipsByEventIds(createClient(), leagueId, extraIds).catch(() => []) : []
  const all = [...mine, ...extra.filter(c => (c.game_day ?? '').startsWith(`${year}-`))]
  return { total: mine.length, picked: pickRecapClips(all, new Set(pins), marks) }
}

const VERSION = 'v25'
/** 기록·설정이 바뀌면 태그로 바로 비워지므로 시간 만료는 하루로 넉넉히 */
const cacheOpts = (leagueId: string) => ({ tags: [`league-${leagueId}`, `league-${leagueId}-games`, `league-${leagueId}-events`], revalidate: 86_400 })

// ⚠ 캐시 이름표에는 넘긴 함수의 「글자」도 들어간다. 화살표 함수로 넘기면 압축된 변수 이름이 배포·화면마다 달라져
//   미리 만든 것을 못 찾고 4~5초씩 다시 만들었다(2026-12-22). bind 한 함수는 글자가 늘 같다 → 구분은 VERSION 하나로만.
export function getCachedRecap(leagueId: string, pid: string, year: number, given?: Base): Promise<RecapData | null> {
  return unstable_cache(buildRecap.bind(null, leagueId, pid, year, given), [`season-recap-${VERSION}`, leagueId, pid, String(year)], cacheOpts(leagueId))()
}

/** 회원 모두의 리캡을 미리 만들어 둔다(2026-12-22 운영진) — cron(warm-cards)이 2분마다 부른다.
 *  「다 만들었다」 표시 하나만 읽고 끝나므로 차 있을 때는 값이 거의 안 든다. 기록이 바뀌면 표시도 같이 지워져 다시 만든다. */
export function warmRecaps(leagueId: string, year: number): Promise<{ made: number }> {
  return unstable_cache(makeAll.bind(null, leagueId, year), [`season-recap-warm-${VERSION}`, leagueId, String(year)], cacheOpts(leagueId))()
}
async function makeAll(leagueId: string, year: number) {
  const base = await getBase(leagueId, year)
  for (let i = 0; i < base.playedIds.length; i += 5) await Promise.all(base.playedIds.slice(i, i + 5).map(id => getCachedRecap(leagueId, id, year, base)))
  return { made: base.playedIds.length }
}
