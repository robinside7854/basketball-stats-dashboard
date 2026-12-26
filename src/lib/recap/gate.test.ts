// 실행: node --test --import jiti/register src/lib/recap/gate.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { recapGateOf, type GateGame } from './gateRule'

const H = 3600_000
const g = (n: number, is_started: boolean, is_complete: boolean, video = true): GateGame[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${is_started}${is_complete}${i}`, is_started, is_complete, youtube_url: video ? 'v' : null }))

test('빈 칸만 있으면 닫힘', () => assert.equal(recapGateOf(g(9, false, false, false), null, 0).open, false))
test('1경기만 마감하고 다음 경기 전이면 닫힘', () => assert.equal(recapGateOf(g(1, true, true, false), 0, H).open, false))
test('영상이 붙은 경기가 남았으면 오래 조용해도 닫힘', () => assert.equal(recapGateOf([...g(8, true, true), ...g(1, false, false)], 0, 99 * H).open, false))
test('9경기 마감이면 바로 열림(남은 빈 칸은 무시)', () => assert.deepEqual(recapGateOf([...g(9, true, true), ...g(1, false, false, false)], null, 0), { open: true, done: 9, total: 9 }))
test('8경기 마감이면 바로 열림', () => assert.deepEqual(recapGateOf(g(8, true, true), null, 0), { open: true, done: 8, total: 8 }))
test('10번째 경기 기록 중이면 닫힘', () => assert.equal(recapGateOf([...g(9, true, true), ...g(1, true, false)], null, 0).open, false))
test('7경기만 한 날은 3시간 조용하면 열림', () => {
  assert.equal(recapGateOf(g(7, true, true), 0, 2 * H).open, false)
  assert.equal(recapGateOf(g(7, true, true), 0, 3 * H).open, true)
})
