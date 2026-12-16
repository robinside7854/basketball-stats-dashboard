import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { glyphSet, loadKoreanFont } from '@/lib/og/font'
import { resolveDraftShortLink } from '@/lib/draft/shortLink'
import { clubLogoOf } from '@/lib/league/leagueLogo'
import { renderOnballCard } from '@/lib/og/onballCard'

// 드래프트 초대 링크 미리보기(2026-12-16 운영진) — 드래프트 무대 그림 위에 「27.1Q DRAFT」 + 동호회 로고.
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

const INVITE = '드래프트에 초대합니다'
const SUB = '팀장·운영진은 로그인하면 자기 자리로'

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
  const font = await loadKoreanFont(glyphSet('ONBALL DRAFT NIGHT', qName, 'DRAFT', INVITE, SUB), 900)
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: '#0b1220', fontFamily: 'NotoKR' }}>
        {bg && <img src={bg} width={1200} height={630} alt="" style={{ position: 'absolute', inset: 0, width: 1200, height: 630 }} />}
        {/* 글자가 읽히게 왼쪽을 어둡게 */}
        <div style={{ position: 'absolute', inset: 0, display: 'flex', background: 'linear-gradient(90deg, rgba(8,12,22,0.94) 0%, rgba(8,12,22,0.82) 42%, rgba(8,12,22,0.25) 75%, rgba(8,12,22,0.15) 100%)' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 10, display: 'flex', background: '#F5C95C' }} />
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 80px', width: 760 }}>
          <div style={{ display: 'flex', fontSize: 30, letterSpacing: 8, color: '#F5C95C', fontWeight: 900 }}>ONBALL DRAFT NIGHT</div>
          <div style={{ display: 'flex', alignItems: 'baseline', marginTop: 18 }}>
            <span style={{ fontSize: 168, lineHeight: 1, fontWeight: 900, color: '#ffffff', letterSpacing: -4 }}>{qName}</span>
          </div>
          <div style={{ display: 'flex', fontSize: 92, lineHeight: 1, fontWeight: 900, color: '#F5C95C', letterSpacing: 6, marginTop: 4 }}>DRAFT</div>
          <div style={{ display: 'flex', fontSize: 44, fontWeight: 900, color: '#ffffff', marginTop: 40 }}>{INVITE}</div>
          <div style={{ display: 'flex', fontSize: 28, fontWeight: 900, color: '#cbd5e1', marginTop: 12 }}>{SUB}</div>
        </div>
        {logo && (
          <div style={{ position: 'absolute', right: 64, top: 56, width: 200, height: 200, borderRadius: 100, background: 'rgba(255,255,255,0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '6px solid #F5C95C' }}>
            <img src={logo} width={168} height={168} alt="" />
          </div>
        )}
      </div>
    ),
    { ...size, fonts: font ? [{ name: 'NotoKR', data: font, weight: 900, style: 'normal' }] : undefined },
  )
}
