import { NBA_PERSON_IDS } from '@/lib/stats/nbaComps'

/**
 * NBA 얼굴 사진을 같은 사이트 주소로 건네준다 — 리캡 「그림으로 저장」 전용.
 * NBA 사진 서버는 다른 사이트가 그림 데이터를 읽는 것을 막아(CORS) 저장 그림에 사진이 빠진다.
 * 주소 = /api/nba-face/<번호>(큰 사진, 없으면 작은 사진) · /api/nba-face/<번호>-s(작은 사진).
 * ⚠ 크기를 ?물음표 뒤에 적지 말 것 — html-to-image 가 물음표 앞까지만 보고 같은 그림으로 친다.
 * 닮은꼴 목록에 있는 번호만 받는다(아무 주소나 대신 받아 주지 않게).
 */
const IDS = new Set(Object.values(NBA_PERSON_IDS))

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const m = /^(\d{1,10})(-s)?$/.exec((await params).file)
  if (!m || !IDS.has(Number(m[1]))) return new Response(null, { status: 404 })
  for (const size of m[2] ? ['260x190'] : ['1040x760', '260x190']) {
    try {
      const r = await fetch(`https://cdn.nba.com/headshots/nba/latest/${size}/${m[1]}.png`, { signal: AbortSignal.timeout(6000), cache: 'no-store' })
      if (r.ok && r.headers.get('content-type')?.startsWith('image/')) {
        return new Response(await r.arrayBuffer(), { headers: { 'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=86400, s-maxage=2592000' } })
      }
    } catch { /* 다음 크기로 */ }
  }
  return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } })
}
