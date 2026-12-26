// 실행: JITI_ALIAS='{"@":"<저장소>/src"}' node --test --import jiti/register src/lib/league/seasonTurn.test.ts
//   해가 바뀔 때(2026 → 2027) 분기 판정이 저절로 넘어가는지 — 시계를 옮겨 가며 본다(DB 는 가짜).
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { isQuarterOver, isSeasonOver, lastWeekdayIn, pickCurrentQuarter, pickStatsQuarter, seasonOf } from './currentQuarter'
import { loadLeagueQuarters } from './loadQuarters'

type R = Record<string, unknown>
const RANGE = [['01-01', '03-31'], ['04-01', '06-30'], ['07-01', '09-30'], ['10-01', '12-31']]
const q = (year: number, quarter: number, is_current = false): R =>
  ({ id: `${year}.${quarter}`, league_id: 'L', year, quarter, kind: 'quarter', is_current, start_date: `${year}-${RANGE[quarter - 1][0]}`, end_date: `${year}-${RANGE[quarter - 1][1]}` })

function fakeDb(tables: Record<string, R[]>) {
  const from = (t: string) => {
    const f: ((r: R) => boolean)[] = []
    let patch: R | null = null, lim = Infinity
    const run = () => {
      const rows = (tables[t] ??= []).filter(r => f.every(x => x(r)))
      if (patch) rows.forEach(r => Object.assign(r, patch))
      return { data: rows.slice(0, lim).map(r => ({ ...r })), error: null }
    }
    const b: R = {
      select: () => b, order: () => b, limit: (n: number) => { lim = n; return b },
      update: (p: R) => { patch = p; return b },
      upsert: (rs: R[]) => { for (const r of rs) if (!tables[t].some(x => x.year === r.year && x.quarter === r.quarter)) tables[t].push({ id: `${r.year}.${r.quarter}`, kind: 'quarter', ...r }); return b },
      eq: (k: string, v: unknown) => { if (k !== 'league_id') f.push(r => r[k] === v); return b },
      neq: (k: string, v: unknown) => { f.push(r => r[k] !== v); return b },
      gt: (k: string, v: string) => { f.push(r => (r[k] as string) > v); return b },
      gte: (k: string, v: string) => { f.push(r => (r[k] as string) >= v); return b },
      lte: (k: string, v: string) => { f.push(r => (r[k] as string) <= v); return b },
      in: () => b, maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, no),
    }
    return b
  }
  return { from } as never
}
const day = (date: string, n: number, done = n, extra: R = {}) =>
  Array.from({ length: n }, (_, i) => ({ id: `${date}-${i}`, date, is_started: i < done, is_complete: i < done, youtube_url: 'v', ...extra }))
const base = (games: R[], dates: R[] = []) => ({
  league_quarters: [q(2026, 1), q(2026, 2), q(2026, 3), q(2026, 4, true), q(2027, 1)],
  leagues: [{ id: 'L', rsvp_rules: { game_weekday: 6, capacity: 18 }, team_id: null, mode: 'league' }],
  league_games: games, league_schedule_dates: dates, league_game_events: [] as R[],
})
async function at(iso: string, t: ReturnType<typeof base>) {
  mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) })
  try {
    const r = await loadLeagueQuarters(fakeDb(t), 'L')
    const list = r.quarters!
    return { list, cur: pickCurrentQuarter(list)!.id, stats: pickStatsQuarter(list)!.id, q4: isQuarterOver(list.find(x => x.id === '2026.4')!), y26: isSeasonOver(2026, list) }
  } finally { mock.timers.reset() }
}
const PLAYED = day('2026-12-26', 9)

test('12/26 기록 중 — 아직 안 끝남', async () => assert.equal((await at('2026-12-26T10:00:00+09:00', base(day('2026-12-26', 9, 3)))).q4, false))
test('12/26 9경기 마감 — 4분기·시즌 확정, 지금 분기는 그대로 4분기', async () => {
  const r = await at('2026-12-26T18:40:00+09:00', base(PLAYED))
  assert.deepEqual([r.q4, r.y26, r.cur, r.stats], [true, true, '2026.4', '2026.4'])
})
test('12/19 에는 다음 경기일이 남아 안 끝남', async () => assert.equal((await at('2026-12-22T12:00:00+09:00', base(day('2026-12-19', 9)))).q4, false))
test('송년 번외 경기를 일정에 넣으면 다시 열림', async () =>
  assert.equal((await at('2026-12-28T12:00:00+09:00', base(PLAYED, [{ date: '2026-12-30', is_skipped: false }]))).q4, false))
test('12/31 23:59 → 1/1 00:00 (KST) 에 분기가 넘어감 · 2027 네 분기 생성 · 깃발 이동', async () => {
  assert.equal((await at('2026-12-31T23:59:00+09:00', base(PLAYED))).cur, '2026.4')
  const t = base(PLAYED), r = await at('2027-01-01T00:00:00+09:00', t)
  assert.equal(r.cur, '2027.1')
  assert.equal(r.stats, '2026.4', '첫 경기 전에는 지난 분기 기록을 보여 준다')
  assert.deepEqual(t.league_quarters.filter(x => x.year === 2027).map(x => x.quarter), [1, 2, 3, 4])
  assert.deepEqual(t.league_quarters.filter(x => x.is_current).map(x => x.id), ['2027.1'])
  assert.equal(r.y26, true)
})
test('1/2 첫 경기가 마감되면 2027 1분기로', async () =>
  assert.equal((await at('2027-01-02T09:00:00+09:00', base([...PLAYED, ...day('2027-01-02', 9, 1)]))).stats, '2027.1'))
test('도우미', () => {
  assert.equal(lastWeekdayIn('2026-10-01', '2026-12-31', 6), '2026-12-26')
  assert.equal(lastWeekdayIn('2027-01-01', '2027-03-31', 6), '2027-03-27')
  assert.equal(seasonOf('season:2026'), 2026); assert.equal(seasonOf('all'), null)
})
