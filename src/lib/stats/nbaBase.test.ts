// 실행: node --test --import jiti/register src/lib/stats/nbaBase.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildNbaBase, pickNbaYear } from './nbaBase'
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
