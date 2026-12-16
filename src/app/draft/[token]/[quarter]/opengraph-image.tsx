import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { glyphSet, loadKoreanFont } from '@/lib/og/font'
import { resolveDraftShortLink } from '@/lib/draft/shortLink'
import { clubLogoOf } from '@/lib/league/leagueLogo'
import { renderOnballCard } from '@/lib/og/onballCard'

// 드래프트 초대 링크 미리보기(2026-12-16 운영진) — 드래프트 무대 그림 위에 생중계 그림 · INVITATION · 「27.1Q DRAFT」 + 오른쪽 가운데 큰 동호회 로고.
//   ⚠ 비공개 리그 규칙: 동호회 이름·팀 이름·팀장·선수는 넣지 않는다(로고만 — 리그 링크 카드와 같은 선).
//   분기를 못 찾으면 온볼 공용 카드.
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const alt = '온볼 드래프트 초대'
export const revalidate = 300

async function dataUri(rel: string, mime: string): Promise<string | null> {
  try {
    const buf = await readFile(path.join(process.cwd(), 'public', rel.replace(/^\//, '')))
    return `data:${mime};base64,${buf.toString('base64')}`
  } catch { return null }
}

const INVITE = 'INVITATION'

// 생중계 표시 = 글자 없는 방송 그림(빨간 판 · 가운데 흰 점 · 양옆 전파 둥근 선) — 2026-12-16 운영진 「텍스트가 아닌 형태로」.
function LiveMark() {
  return (
    <svg width="150" height="68" viewBox="0 0 150 68">
      <rect x="0" y="0" width="150" height="68" rx="34" fill="#E5484D" />
      <circle cx="75" cy="34" r="11" fill="#ffffff" />
      <path d="M55 18 A22 22 0 0 0 55 50" stroke="#ffffff" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M42 9 A34 34 0 0 0 42 59" stroke="#ffffff" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M95 18 A22 22 0 0 1 95 50" stroke="#ffffff" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M108 9 A34 34 0 0 1 108 59" stroke="#ffffff" strokeWidth="5" fill="none" strokeLinecap="round" />
    </svg>
  )
}

export default async function Image({ params }: { params: Promise<{ token: string; quarter: string }> }) {
  const { token, quarter } = await params
  const t = await resolveDraftShortLink(token, quarter).catch(() => null)
  if (!t) return renderOnballCard()
  const logoRel = await clubLogoOf(t.leagueId).catch(() => null)
  const [bg, logo] = await Promise.all([
    dataUri('/draft-show/og-stage.jpg', 'image/jpeg'),
    logoRel && logoRel.startsWith('/') ? dataUri(logoRel, 'image/png') : Promise.resolve(null),
  ])
  const qName = t.quarterName
  // 「MIRACLE DRAFT」 — 동호회 주소 이름(org_slug)을 대문자로(2026-12-16 운영진 3차 · 로고와 같은 이름이라 운영진이 넣기로 함)
  const title = `${(t.orgSlug || '').toUpperCase()} DRAFT`.trim()
  const [font, qFont] = await Promise.all([
    loadKoreanFont(glyphSet(title, INVITE, 'LIVE'), 900),
    // 분기 이름 = Inter(2026-12-16 운영진 — Noto 의 Q 꼬리가 길었다)
    loadKoreanFont(glyphSet(qName), 900, 'Inter'),
  ])
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: '#0b1220', fontFamily: 'NotoKR' }}>
        {bg && <img src={bg} width={1200} height={630} alt="" style={{ position: 'absolute', inset: 0, width: 1200, height: 630 }} />}
        {/* 글자가 읽히게 왼쪽을 어둡게 */}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', background: 'linear-gradient(90deg, rgba(8,12,22,0.94) 0%, rgba(8,12,22,0.82) 42%, rgba(8,12,22,0.25) 75%, rgba(8,12,22,0.15) 100%)' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 10, display: 'flex', background: '#F5C95C' }} />
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 80px', width: 760 }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <LiveMark />
            <span style={{ fontSize: 40, fontWeight: 900, color: '#E5484D', letterSpacing: 6, marginLeft: 18 }}>LIVE</span>
          </div>
          {/* 글자 세 줄 = 위아래 같은 크기·같은 자간(INVITATION · 이름 DRAFT)으로 가운데 큰 분기 이름을 감싼다 — 줄 사이 간격도 같게 */}
          <div style={{ display: 'flex', fontSize: 56, lineHeight: 1, letterSpacing: 4, color: '#F5C95C', fontWeight: 900, marginTop: 52 }}>{INVITE}</div>
          <div style={{ display: 'flex', fontSize: 184, lineHeight: 1, fontWeight: 900, color: '#ffffff', letterSpacing: 0, fontFamily: qFont ? 'Inter' : 'NotoKR', marginTop: 20, marginLeft: -6 }}>{qName}</div>
          <div style={{ display: 'flex', fontSize: 56, lineHeight: 1, letterSpacing: 4, color: '#F5C95C', fontWeight: 900, marginTop: 24 }}>{title}</div>
        </div>
        {logo && (
          <div style={{ position: 'absolute', right: 90, top: 145, width: 340, height: 340, borderRadius: 170, background: 'rgba(255,255,255,0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '8px solid #F5C95C' }}>
            <img src={logo} width={290} height={290} alt="" />
          </div>
        )}
      </div>
    ),
    { ...size, fonts: [
      ...(font ? [{ name: 'NotoKR', data: font, weight: 900 as const, style: 'normal' as const }] : []),
      ...(qFont ? [{ name: 'Inter', data: qFont, weight: 900 as const, style: 'normal' as const }] : []),
    ] },
  )
}
