// 실행: node --test --import jiti/register src/lib/recap/shareToken.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeRecapShare, readRecapShare } from './shareToken'

const s = { leagueId: '8eda8257-8907-4bf3-a7de-e5e7fde54a89', pid: '2077658c-8f5f-40c7-9f6f-0b56e1c60041', year: 2026 }
process.env.AUTH_SESSION_SECRET = 'test-a'
const t = makeRecapShare(s)!

test('만든 링크는 그대로 읽힌다', () => assert.deepEqual(readRecapShare(t), s))
test('어느 글자를 바꿔도 열리지 않는다', () => {
  // 마지막 글자는 남는 비트가 있어 같은 값으로 읽힐 수 있다 — 그때도 가리키는 사람은 같다
  for (let i = 0; i < t.length; i++) {
    const r = readRecapShare(t.slice(0, i) + (t[i] === 'A' ? 'B' : 'A') + t.slice(i + 1))
    if (r) { assert.equal(i, t.length - 1); assert.deepEqual(r, s) }
  }
})
test('이상한 값은 열리지 않는다', () => { for (const x of ['', 'abc', t + 'A', t.slice(1), '../' + t]) assert.equal(readRecapShare(x), null) })
test('다른 비밀값 · 비밀값 없음', () => {
  process.env.AUTH_SESSION_SECRET = 'test-b'; assert.equal(readRecapShare(t), null)
  delete process.env.AUTH_SESSION_SECRET; delete process.env.SUPABASE_SERVICE_ROLE_KEY
  assert.equal(makeRecapShare(s), null); assert.equal(readRecapShare(t), null)
})
