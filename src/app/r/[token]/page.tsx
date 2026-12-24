// 공유받은 리캡 — /r/<열쇠> (2026-12-24 운영진). 로그인 없이 누구나 본다. 비공개 리그에서 바깥으로 열린 곳은 이 화면 하나뿐이다.
//   · 열쇠에 적힌 한 사람의 리캡만 읽는다(서명이 맞지 않으면 「없음」). 다른 선수 · 리그 화면으로 가는 길은 두지 않는다.
//   · 링크 미리보기에는 선수 이름과 사진이 나온다(2026-12-24 운영진) · 동호회 이름은 넣지 않는다 · 검색에는 잡히지 않게 한다.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getClubName } from '@/lib/league/clubName'
import { clubLogoOf } from '@/lib/league/leagueLogo'
import { RECAP_MUSIC } from '@/lib/recap/config'
import { sharedRecap } from '@/lib/recap/shared'
import RecapStory from '@/components/league/recap/RecapStory'

export const dynamic = 'force-dynamic'

type P = { params: Promise<{ token: string }> }

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const s = await sharedRecap((await params).token)
  const title = s ? `${s.data.player.name}의 ${s.year} 농구 리캡` : '온볼'
  const description = '한 해 동안 코트에 남긴 기록'
  return {
    title, description, openGraph: { title, description }, twitter: { card: 'summary_large_image', title, description },
    robots: { index: false, follow: false }, referrer: 'strict-origin-when-cross-origin',
  }
}

export default async function SharedRecapPage({ params }: P) {
  const s = await sharedRecap((await params).token)
  if (!s) notFound()
  const [club, logo] = await Promise.all([getClubName(s.leagueId), clubLogoOf(s.leagueId)])
  // mm-shell = 리그 화면과 같은 색 묶음(globals.css)을 켠다
  return (
    <div className="mm-shell min-h-dvh">
      <RecapStory data={s.data} year={s.year} base="/" club={club ?? ''} logo={logo} roster={[]} music={RECAP_MUSIC} visitor />
    </div>
  )
}
