// 실행: node --test --import jiti/register src/lib/stats/secondChance.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { secondChanceIds } from './secondChance'

let n = 0
const E = (t: number, team: string, type: string, result: string | null = null, q = 1) =>
  ({ id: ++n, league_game_id: 'g', quarter: q, video_timestamp: t, team_id: team, type, result })

test('공격 리바운드 뒤 같은 팀 득점 = 세컨드 찬스', () => {
  const ev = [E(10, 'A', 'shot_layup', 'missed'), E(11, 'A', 'oreb'), E(13, 'A', 'shot_post', 'made')]
  assert.deepEqual([...secondChanceIds(ev)], [String(ev[2].id)])
})

test('상대 기록이 끼면 끊긴다', () => {
  const ev = [E(11, 'A', 'oreb'), E(13, 'B', 'block'), E(15, 'A', 'shot_post', 'made')]
  assert.equal(secondChanceIds(ev).size, 0)
})

test('넣은 뒤 앤드원·자유투는 같은 공격 · 새 야투는 아님', () => {
  const ev = [E(11, 'A', 'oreb'), E(12, 'A', 'shot_layup', 'made'), E(13, 'A', 'and_one', 'made'), E(20, 'A', 'shot_3p', 'made')]
  const ids = secondChanceIds(ev)
  assert.ok(ids.has(String(ev[1].id)) && ids.has(String(ev[2].id)))
  assert.ok(!ids.has(String(ev[3].id)))
})

test('24초 넘으면 아님 · 우리 스틸 뒤도 아님 · 쿼터가 다르면 아님', () => {
  assert.equal(secondChanceIds([E(0, 'A', 'oreb'), E(30, 'A', 'shot_2p_mid', 'made')]).size, 0)
  assert.equal(secondChanceIds([E(0, 'A', 'oreb'), E(3, 'A', 'steal'), E(5, 'A', 'shot_layup', 'made')]).size, 0)
  assert.equal(secondChanceIds([E(0, 'A', 'oreb', null, 1), E(3, 'A', 'shot_layup', 'made', 2)]).size, 0)
})
