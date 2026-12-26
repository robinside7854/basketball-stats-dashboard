'use client'
// 홈 맨 위 「지난 토요일 나」 (2026-10-26 점검 MVP 1) — 앱을 연 회원에게 첫 화면에서 「내 얘기」를 숫자로.
//   점검 결과: 홈·박스스코어·스탯·내 기록 어디에도 「그날 내가 몇 점」이 첫 화면에 없었다(10/14 「내 카드」 삭제 이후).
//   그때 카드가 느렸던 이유(/auth/dashboard 전체 기간 계산)를 피해, 홈이 이미 받는 그날 박스스코어 한 번에서 만든다
//   (HomeMeContext — 요청 추가 없음). 개인 데이터라 브라우저에서만 그린다(홈 나머지는 사용자 공용 서버 캐시).
//   2026-12-26: 숫자는 박스스코어 표(MyBoxLine)로.
import Link from 'next/link'
import { track } from '@vercel/analytics'
import { ChevronRight, ClipboardList, PlayCircle } from 'lucide-react'
import { useCurrentUser } from '@/contexts/LeagueAuthContext'
import MyBoxLine from './MyBoxLine'
import { useHomeMe } from './HomeMeContext'
import { RecordBar } from '@/components/league/ui/viz'

function shortDate(date: string): string {
  const d = new Date(date + 'T00:00:00')
  const days = ['일', '월', '화', '수', '목', '금', '토']
  return `${d.getMonth() + 1}/${d.getDate()} (${days[d.getDay()]})`
}

// embedded — 홈에서는 「지난 토요일」 카드(LastRoundTimeline) 안에 한 줄로 들어간다(2026-11-09 운영진 — 두 카드를 합침).
//   카드 테두리·제목·버튼 없이 숫자 칸만(내 승패 막대는 아래 팀별 승패와 겹쳐 2026-12-03 뺐다). 박스스코어·하이라이트 버튼은 그 카드 것을 쓴다. /me 는 종전 카드 그대로.
export default function MyLastDay({ base, embedded = false }: { base: string; embedded?: boolean }) {
  const { isMember, serverMember, status, day } = useHomeMe()
  const { user } = useCurrentUser()
  // 회원이 아니면 자리도 잡지 않는다. 회원인데 아직 받는 중이면 같은 높이의 자리.
  if (!serverMember) return null
  if (!isMember || status === 'loading' || status === 'idle') {
    if (embedded) return <div aria-hidden className="mm-shimmer h-[176px]" style={{ borderRadius: 'var(--mm-radius-ctl)' }} />
    return <div aria-hidden className="mm-shimmer h-[250px]" style={{ borderRadius: 'var(--mm-radius-card)' }} />
  }
  if (status === 'error' || !day) return null

  const line = day.line
  const cardStyle = {
    background: 'var(--mm-panel)',
    border: '1px solid var(--mm-rule)',
    borderRadius: 'var(--mm-radius-card)',
    boxShadow: 'var(--mm-edge-light), var(--mm-shadow-sm)',
  } as const

  if (!line) {
    if (embedded) return null
    return (
      <section aria-label="지난 경기일 내 기록" className="px-16px py-16px lg:px-24px flex items-center justify-between gap-16px" style={cardStyle}>
        <p className="text-sm font-bold break-keep" style={{ color: 'var(--mm-ink-soft)' }}>
          {shortDate(day.date)}엔 내 기록이 없어요
        </p>
        <Link href={`${base}/me`} className="mm-press inline-flex items-center gap-1 min-h-11 text-xs font-black whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>
          프로필 <ChevronRight size={14} aria-hidden />
        </Link>
      </section>
    )
  }

  const { w, l, d } = day.record
  const games = w + l + d
  // 숫자 여섯 개를 띄어 놓던 것 → 박스스코어 표(2026-12-26 운영진) — 정본 MyBoxLine
  if (embedded) return <MyBoxLine line={line} who={{ name: user?.name ?? '나', photo: user?.photo_url ?? null, games }} />

  return (
    <section data-report-card aria-labelledby="my-last-day-title" className="px-16px pt-16px pb-16px" style={cardStyle}>
      <div className="flex items-baseline justify-between gap-8px">
        <h2 id="my-last-day-title" className="t-label" style={{ color: 'var(--mm-yellow-strong)' }}>
          {shortDate(day.date)} · {games}경기 출전
        </h2>
      </div>

      <div className="mt-8px"><MyBoxLine line={line} /></div>

      {games > 0 && (
        <div className="mt-8px">
          <RecordBar wins={w} losses={l} draws={d} height={22} />
        </div>
      )}

      {/* 프로필 「핵심만」 1단계(2026-12-05): 두 단추 반반 · 「그날 기록표에서 보기」 → 「박스스코어」(다른 화면과 같은 이름) */}
      <div className="mt-8px grid grid-cols-2 gap-8px">
        <Link
          href={`${base}/boxscore/${day.date}?hl=mine`}
          onClick={() => track('profile_click', { what: 'my_highlights' })}
          className="mm-press inline-flex items-center justify-center gap-1.5 px-1 min-h-11 text-sm font-bold whitespace-nowrap"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}
        >
          <PlayCircle size={15} className="shrink-0" aria-hidden /> 내 하이라이트
        </Link>
        <Link
          href={`${base}/boxscore/${day.date}?me=1`}
          onClick={() => track('profile_click', { what: 'boxscore' })}
          className="mm-press inline-flex items-center justify-center gap-1.5 px-1 min-h-11 text-sm font-bold whitespace-nowrap"
          style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}
        >
          <ClipboardList size={15} className="shrink-0" aria-hidden /> 박스스코어
        </Link>
      </div>
    </section>
  )
}
