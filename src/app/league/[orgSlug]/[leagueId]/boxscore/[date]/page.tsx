import type { Metadata } from 'next'
import { getClubName } from '@/lib/league/clubName'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/admin'
import BoxscoreContent from '@/components/league/BoxscoreContent'
import ShareLinkButton from '@/components/league/ShareLinkButton'
import LeagueSubTabs from '@/components/league/LeagueSubTabs'
import { isLeaguePrivateGated } from '@/lib/auth/guard'

type Params = { orgSlug: string; leagueId: string; date: string }

// YYYY-MM-DD 유효성 (부드럽게)
function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00`)
  return !Number.isNaN(d.getTime())
}

function formatKorean(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`)
  const days = ['일', '월', '화', '수', '목', '금', '토']
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${days[d.getDay()]})`
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { leagueId, date } = await params
  if (!isValidDate(date)) return { title: '온볼 — 박스스코어' }

  // 비공개 리그는 탭 제목에도 클럽명을 노출하지 않는다 — layout.tsx generateMetadata 와 동일 원칙.
  // openGraph/twitter 를 지정하지 않고 그대로 반환하면 루트의 온볼 브랜드 값을 상속해
  // 공유 카드에서도 "로그인이 필요합니다" 조차 드러나지 않는다.
  // 2026-11-10 운영진: 탭 제목에 동호회 이름(잠금 화면과 같은 선). 링크 미리보기(openGraph)는 종전대로 중립.
  const club = await getClubName(leagueId)
  if (await isLeaguePrivateGated(leagueId)) {
    return { title: club ? `${club} — 회원 전용` : '로그인이 필요합니다', description: '회원 전용 페이지입니다.' }
  }

  const ogTitle = `온볼 — ${formatKorean(date)} 박스스코어`
  const title = club ? `${club} — ${formatKorean(date)} 박스스코어` : ogTitle
  const description = `${formatKorean(date)} 경기 박스스코어 · 팀별 · 개인 스탯 · 팀 비교`
  return { title, description, openGraph: { title: ogTitle, description }, twitter: { title: ogTitle, description } }
}

export default async function BoxscorePage({
  params,
  // ?game=<id> — 그 경기를 펼친 채로 연다. 명경기 카드가 "그날"이 아니라 "그 경기"로 보낸다.
  // ?hl= · ?tab= — 하이라이트 범위 · 안쪽 탭 (2026-10-15)
  searchParams,
}: {
  params: Promise<Params>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { orgSlug, leagueId, date } = await params
  const sp = await searchParams
  if (!isValidDate(date)) notFound()

  // 비공개 리그 raw HTML 누출 방지 — layout.tsx 주석 참조 (Next 가 layout·page 병렬 렌더이므로
  // 상위 layout 의 게이트만으론 이 페이지 자체의 DB 조회·렌더를 막지 못한다).
  if (await isLeaguePrivateGated(leagueId)) return null

  // 리그 유효성 확인 + 이름 조회 (공유 이미지 헤더에 사용)
  const supabase = createClient()
  const { data: league } = await supabase
    .from('leagues')
    .select('name')
    .eq('id', leagueId)
    .eq('org_slug', orgSlug)
    .single()
  if (!league) notFound()
  // 멀티테넌트 전환(온볼): DB에 리그명이 없을 때 다른 클럽명으로 폴백하지 않고 중립 라벨 사용
  const leagueName = (league.name as string) ?? '리그'

  // 홈 「지난 토요일 나」·「내 하이라이트」에서 왔으면(?me·?hl) 뒤로가기는 홈으로 — 늘 일정으로 튀었다(2026-10-26)
  const backHref = sp?.me || sp?.hl ? `/league/${orgSlug}/${leagueId}` : `/league/${orgSlug}/${leagueId}/schedule`

  return (
    <div className="mm-brand space-y-4">
      {/* 경기 우산 서브탭 — /boxscore 인덱스 redirect 도착지에서 서브탭 바가 사라지는 문제 수정
          (Minor 5). ChevronLeft 백링크(일정으로)는 그대로 유지 — record/page.tsx 에도 동일하게
          서브탭 바 + 개별 백링크가 함께 있는 기존 패턴이라 중복이 아니라 보완 관계(전체 탐색 vs
          바로 직전 화면 복귀). */}
      <LeagueSubTabs group="games" />
      {/* 페이지 헤더 — 뒤로가기 · 날짜 · 공유 링크 */}
      <div
        // 폰: 줄바꿈을 허용하면 「링크 복사」 버튼만 아랫줄 왼쪽에 홀로 떨어졌다 → 제목이 두 줄로 접히고 버튼은 오른쪽에 남게
        className="flex flex-nowrap sm:flex-wrap items-center justify-between gap-3 px-4 py-4 lg:px-6 lg:py-5"
        style={{
          background: 'var(--mm-panel)',
          border: '1px solid var(--mm-rule)',
          borderRadius: 'var(--mm-radius-card)', boxShadow: 'var(--mm-edge-light), var(--mm-shadow-sm)',
        }}
      >
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <Link
            href={backHref}
            aria-label="경기 일정으로 돌아가기"
            className="inline-flex items-center justify-center min-h-11 min-w-11 cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)] focus-visible:ring-offset-1 shrink-0"
            style={{ color: 'var(--mm-ink-soft)' }}
          >
            <ChevronLeft size={20} aria-hidden />
          </Link>
          <div className="min-w-0">
            <h1
              className="font-black break-keep"
              style={{ color: 'var(--mm-ink)', fontSize: 'clamp(20px, 5vw, 28px)', letterSpacing: '-0.005em', lineHeight: 1.15 }}
            >
              {/* 날짜는 한 덩어리 — 「2026-11-」에서 꺾였다(2026-12-01). 좁으면 「박스스코어」만 아랫줄로 */}
              <span className="whitespace-nowrap">{date}</span>{' '}<span className="whitespace-nowrap">박스스코어</span>
            </h1>
            <p
              className="text-xs font-bold mt-1"
              style={{ color: 'var(--mm-muted)' }}
            >
              {leagueName}
            </p>
          </div>
        </div>
        <div className="shrink-0">
          <ShareLinkButton label="링크 복사" />
        </div>
      </div>

      {/* 콘텐츠 */}
      <BoxscoreContent
        leagueId={leagueId}
        date={date}
        leagueName={leagueName}
        initialGameId={typeof sp?.game === 'string' ? sp.game : undefined}
        // ?hl=mine|team|all — 홈 「내 하이라이트 ▶」 등 명시적 딥링크일 때만 하이라이트 보기를 펼친다(기본은 접힘)
        initialHl={sp?.hl === 'mine' || sp?.hl === 'team' || sp?.hl === 'all' ? sp.hl : null}
        // ?tab= — 안쪽 탭 기억(검증은 BoxscoreContent 가 한다)
        initialTab={typeof sp?.tab === 'string' ? sp.tab : null}
        initialMe={sp?.me === '1'}
      />
    </div>
  )
}
