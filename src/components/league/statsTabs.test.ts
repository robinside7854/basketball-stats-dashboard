// 실행: JITI_JSX=1 node --test --import jiti/register src/components/league/statsTabs.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { getStatsGroupTabs } from './statsTabs'

test('스탯 서브탭은 리더보드 · 명단 · 팀 · 어워즈 (리더보드가 맨 왼쪽)', () => {
  const tabs = getStatsGroupTabs('/league/o/l', 'teams')
  assert.deepEqual(tabs.map(t => t.label), ['리더보드', '명단', '팀', '어워즈'])
  assert.deepEqual(tabs.map(t => t.href), ['/league/o/l/stats', '/league/o/l/players', '/league/o/l/teams', '/league/o/l/awards'])
  assert.equal(tabs[2].active, true)
  assert.equal(getStatsGroupTabs('/league/o/l', 'leaderboard')[0].active, true)
})
