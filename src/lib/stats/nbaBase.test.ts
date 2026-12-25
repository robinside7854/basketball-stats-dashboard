// 실행: node --test --import jiti/register src/lib/stats/nbaBase.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildNbaBase, daysToQualify, nbaLockOf, pickNbaYear, type NbaBaseBundle } from './nbaBase'
import type { PlayerStat } from '@/types/league'

test('새 시즌 초반에는 지난 시즌, 한 분기쯤 쌓이면 올해', () => {
  assert.equal(pickNbaYear(2027, 0, 45), 2026)
  assert.equal(pickNbaYear(2027, 9, 45), 2026)
  assert.equal(pickNbaYear(2027, 10, 45), 2027)
})

test('지난 시즌이 없거나 짧으면 · 지난 시즌을 직접 골랐으면 그 해 그대로', () => {
  assert.equal(pickNbaYear(2027, 2, 4), 2027)
  assert.equal(pickNbaYear(2026, 2, null), 2026)
})

test('자격(경기일 30%) 미달 선수는 빠진다', () => {
  const p = (id: string, gp: number, pts: number) => ({ player_id: id, gp, pts, reb: 5 * gp, oreb: gp, dreb: 4 * gp, ast: 3 * gp, stl: gp, blk: gp, tov: gp,
    fgm: 4 * gp, fga: 9 * gp, fg3m: gp, fg3a: 3 * gp, ftm: gp, fta: 2 * gp, lu_a: 10, ds_a: 11, md_a: 12 }) as unknown as PlayerStat
  const r = buildNbaBase(2026, { total_rounds: 20, players: [p('a', 20, 200), p('b', 18, 100), p('c', 15, 90), p('d', 10, 40), p('e', 2, 60)] }, null)
  assert.equal(r.year, 2026)
  assert.equal(r.byId.e, undefined)
  assert.deepEqual(r.byId.a.shots, [10, 11, 12, 60])
  assert.equal(r.byId.a.axes.length, 6)
})

const lockBundle = (year: number, picked: number, total: number, min: number, gp: number): NbaBaseBundle => ({ year: picked, byId: {}, short: { year, total, min, gp: { a: gp } } })
test('모자란 날 — 경기일이 늘면 기준도 늘어나는 것까지 센다', () => {
  assert.equal(daysToQualify(11, 43), 3) // 13일이 아니라 46일의 30% = 14일
  assert.equal(daysToQualify(13, 43), 0)
  assert.equal(daysToQualify(0, 0), 1)
})
test('안내 — 시즌 중 / 채울 수 없음 / 새 시즌 초반 / 자격 있음', () => {
  const open = nbaLockOf(lockBundle(2026, 2026, 20, 6, 4), 'a', '2026-06-01')!
  assert.deepEqual([open.kind, open.more, open.need], ['open', 3, 7])
  const missed = nbaLockOf(lockBundle(2026, 2026, 43, 13, 11), 'a', '2026-12-25')!
  assert.deepEqual([missed.kind, missed.more, missed.nextYear, missed.nextNeed], ['missed', 2, 2027, 3])
  const next = nbaLockOf(lockBundle(2027, 2026, 4, 2, 1), 'a', '2027-01-30')!
  assert.deepEqual([next.kind, next.year, next.more], ['next', 2027, 2])
  assert.equal(nbaLockOf(lockBundle(2026, 2026, 43, 13, 11), 'b', '2026-12-25'), null)
})
