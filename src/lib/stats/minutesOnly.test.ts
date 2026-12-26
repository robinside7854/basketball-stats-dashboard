// 실행: node --test --import jiti/register src/lib/stats/minutesOnly.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { minutesOnlyPlayed } from './minutesOnly'

test('그날 다른 팀으로만 기록된 선수 = 안 나온 것', () => assert.equal(minutesOnlyPlayed(null, new Set(['C']), 'A', 'B'), false))
test('이 경기 팀으로 기록된 날이면 기록이 없어도 나온 것', () => assert.equal(minutesOnlyPlayed(null, new Set(['B']), 'A', 'B'), true))
test('이 경기 한정 배정이 있으면 나온 것', () => assert.equal(minutesOnlyPlayed('A', new Set(['C']), 'A', 'B'), true))
test('그날 기록이 하나도 없으면 그대로 둔다', () => assert.equal(minutesOnlyPlayed(null, undefined, 'A', 'B'), true))
