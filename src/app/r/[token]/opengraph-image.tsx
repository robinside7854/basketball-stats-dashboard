// 공유받은 리캡의 링크 미리보기 그림 — 그리기는 lib/recap/ogCard.tsx. 열쇠가 맞지 않으면 온볼 공용 카드
import { renderOnballCard } from '@/lib/og/onballCard'
import { clubLogoOf } from '@/lib/league/leagueLogo'
import { renderRecapCard } from '@/lib/recap/ogCard'
import { sharedRecap } from '@/lib/recap/shared'

export const dynamic = 'force-dynamic'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/jpeg'
export const alt = '농구 리캡'

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const s = await sharedRecap((await params).token)
  if (!s) return renderOnballCard()
  const { name, photo_url } = s.data.player
  return renderRecapCard({ year: s.year, name, photo: photo_url, logo: await clubLogoOf(s.leagueId) })
}
