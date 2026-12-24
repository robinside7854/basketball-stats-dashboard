// 공유 링크 미리보기 그림(1200×630) — 리캡 표지와 같은 모양: 남색 바탕 · 큰 노란 연도 · 프로필 사진 (2026-12-24 운영진)
//   본인이 공유한 링크라 선수 이름과 사진을 넣는다(운영진 결정 — 비공개 리그 중립 규칙의 예외). 동호회 이름 · 기록은 넣지 않는다.
//   사진이 들어가 PNG 로는 무겁다 → 메신저가 빨리 받게 JPEG 로 바꿔 보낸다.
import { ImageResponse } from 'next/og'
import sharp from 'sharp'
import { glyphSet, loadKoreanFont } from '@/lib/og/font'
import { siteUrl } from '@/lib/siteUrl'

const W = 1200, H = 630, PHOTO_W = 560, PHOTO_X = 612
const BG = '#1D2532', YELLOW = '#F5C95C'
const LABEL = 'RECAP REPORT', LINE = '한 해 동안 코트에 남긴 발자국'

/** 그림을 필요한 크기로 줄여 넣는다. 못 받으면 그 그림만 빼고 그린다 */
async function picture(src: string | null, w: number, h: number, photo: boolean): Promise<string | null> {
  if (!src) return null
  try {
    const res = await fetch(new URL(src, siteUrl()), { signal: AbortSignal.timeout(4000) })
    if (!res.ok) return null
    const img = sharp(Buffer.from(await res.arrayBuffer())).resize(w, h, photo ? { fit: 'cover', position: 'top' } : { fit: 'contain', background: '#0000' })
    return photo ? `data:image/jpeg;base64,${(await img.jpeg({ quality: 90 }).toBuffer()).toString('base64')}` : `data:image/png;base64,${(await img.png().toBuffer()).toString('base64')}`
  } catch { return null }
}

export async function renderRecapCard({ year, name, photo, logo }: { year: number; name: string; photo: string | null; logo: string | null }) {
  const title = `${name}의 농구`
  const [face, mark, ko, num] = await Promise.all([
    picture(photo, PHOTO_W, 700, true), picture(logo, 144, 144, false),
    loadKoreanFont(glyphSet(title, LINE), 900), loadKoreanFont(glyphSet(String(year), LABEL), 400, 'Bebas+Neue'),
  ])
  const png = await new ImageResponse(
    (
      <div style={{ width: W, height: H, display: 'flex', position: 'relative', background: BG, fontFamily: 'NotoKR' }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- satori 는 img 만 받는다 */}
        {face && <img src={face} width={PHOTO_W} height={700} style={{ position: 'absolute', left: PHOTO_X, top: 0 }} />}
        {/* 표지처럼 사진 가장자리가 바탕으로 스며들게 */}
        <div style={{ position: 'absolute', left: PHOTO_X - 2, top: 0, width: 130, height: H, display: 'flex', background: `linear-gradient(90deg, ${BG} 0%, rgba(29,37,50,0) 100%)` }} />
        <div style={{ position: 'absolute', left: PHOTO_X + PHOTO_W - 100, top: 0, width: 102, height: H, display: 'flex', background: `linear-gradient(270deg, ${BG} 0%, rgba(29,37,50,0) 100%)` }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 150, display: 'flex', background: `linear-gradient(0deg, ${BG} 0%, rgba(29,37,50,0) 100%)` }} />
        <div style={{ position: 'absolute', left: 72, top: 0, height: H, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- satori 는 img 만 받는다 */}
            {mark && <img src={mark} width={72} height={72} style={{ marginRight: 18 }} />}
            <span style={{ fontFamily: 'Bebas', fontSize: 46, letterSpacing: 5, color: '#ffffff', lineHeight: 1 }}>{LABEL}</span>
          </div>
          <div style={{ display: 'flex', fontFamily: 'Bebas', fontSize: 340, lineHeight: 0.8, letterSpacing: -6, color: YELLOW, marginTop: 40, marginLeft: -6 }}>{year}</div>
          <div style={{ display: 'flex', fontSize: name.length > 5 ? 60 : 76, lineHeight: 1.1, letterSpacing: -2, color: '#ffffff', marginTop: 26, whiteSpace: 'nowrap' }}>{title}</div>
          <div style={{ display: 'flex', fontSize: 30, lineHeight: 1.2, color: '#B9C1CD', marginTop: 14, whiteSpace: 'nowrap' }}>{LINE}</div>
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 12, display: 'flex', background: YELLOW }} />
      </div>
    ),
    { width: W, height: H, fonts: [
      ...(ko ? [{ name: 'NotoKR', data: ko, weight: 900 as const, style: 'normal' as const }] : []),
      ...(num ? [{ name: 'Bebas', data: num, weight: 400 as const, style: 'normal' as const }] : []),
    ] },
  ).arrayBuffer()
  return new Response(new Uint8Array(await sharp(Buffer.from(png)).jpeg({ quality: 88 }).toBuffer()), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600' } })
}
