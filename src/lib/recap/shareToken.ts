// 리캡 공유 링크 열쇠 (2026-12-24 운영진 「비공개 리그여도 이 링크만큼은 회원이 아니어도 열린다」)
//   /r/<열쇠> — 리그 · 선수 · 해를 담고 서버만 아는 값으로 서명한다. 한 글자라도 바꾸면 열리지 않으니 남의 리캡 주소를 짐작해 만들 수 없다.
//   DB 에 저장하지 않으므로 나간 링크를 하나씩 끌 수는 없다(공유 창에서 미리 알린다). 모두 끄려면 KIND 의 숫자를 올린다.
import { createHmac, timingSafeEqual } from 'node:crypto'

export type RecapShare = { leagueId: string; pid: string; year: number }
const KIND = 'recap-share:v1'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BODY = 33, SIG = 16

// 로그인 쿠키와 같은 비밀값을 쓰되 KIND 로 쓰임을 가른다. 비밀값이 없는 곳에서는 만들지도 열지도 않는다
const secret = () => process.env.AUTH_SESSION_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? null
const sign = (key: string, body: Buffer) => createHmac('sha256', key).update(KIND).update('\0').update(body).digest().subarray(0, SIG)
const toId = (b: Buffer) => b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')

export function makeRecapShare({ leagueId, pid, year }: RecapShare): string | null {
  const key = secret()
  if (!key || !UUID.test(leagueId) || !UUID.test(pid) || year < 2000 || year > 2255) return null
  const body = Buffer.concat([Buffer.from([year - 2000]), Buffer.from(leagueId.replace(/-/g, ''), 'hex'), Buffer.from(pid.replace(/-/g, ''), 'hex')])
  return Buffer.concat([body, sign(key, body)]).toString('base64url')
}

export function readRecapShare(token: string): RecapShare | null {
  const key = secret()
  if (!key || !/^[\w-]{60,72}$/.test(token)) return null
  const all = Buffer.from(token, 'base64url')
  if (all.length !== BODY + SIG) return null
  const body = all.subarray(0, BODY)
  if (!timingSafeEqual(all.subarray(BODY), sign(key, body))) return null
  return { year: 2000 + body[0], leagueId: toId(body.subarray(1, 17)), pid: toId(body.subarray(17, 33)) }
}
