'use client'
// 홈 맨 위 「지난 토요일 나」 (2026-10-26 점검 MVP 1) — 앱을 연 회원에게 첫 화면에서 「내 얘기」를 숫자로.
//   점검 결과: 홈·박스스코어·스탯·내 기록 어디에도 「그날 내가 몇 점」이 첫 화면에 없었다(10/14 「내 카드」 삭제 이후).
//   그때 카드가 느렸던 이유(/auth/dashboard 전체 기간 계산)를 피해, 홈이 이미 받는 그날 박스스코어 한 번에서 만든다
//   (HomeMeContext — 요청 추가 없음). 개인 데이터라 브라우저에서만 그린다(홈 나머지는 사용자 공용 서버 캐시).
//   막대 없이 숫자만(2026-10-25 운영진).
import Link from 'next/link'
import { track } from '@vercel/analytics'
import { ChevronRight, ClipboardList, PlayCircle } from 'lucide-react'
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
  // 회원이 아니면 자리도 잡지 않는다. 회원인데 아직 받는 중이면 같은 높이의 자리.
  if (!serverMember) return null
  if (!isMember || status === 'loading' || status === 'idle') {
    if (embedded) return <div aria-hidden className="mm-shimmer h-[84px] lg:h-full lg:min-h-[84px]" style={{ borderRadius: 'var(--mm-radius-ctl)' }} />
    return <div aria-hidden className="mm-shimmer h-[132px]" style={{ borderRadius: 'var(--mm-radius-card)' }} />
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
  // 스틸·블록 추가(2026-11-08 운영진) — 숫자 5개
  // 출전 경기를 득점 왼쪽에(2026-11-09 운영진 — 오른쪽 득점 순위 고리는 뺐다)
  const big: Array<[string, number]> = [['출전', games], ['득점', line.pts], ['리바', line.reb], ['어시', line.ast], ['스틸', line.stl], ['블록', line.blk]]

  // 칸마다 가운데 정렬(2026-11-10 운영진 — 왼쪽 붙임이면 두 자리 숫자 칸이 옆으로 쏠려 보이고 오른쪽 끝이 비었다)
  const stats = (
    <dl className="grid grid-cols-6 gap-8px sm:gap-8px flex-1 min-w-0" style={{ containerType: 'inline-size' }}>
      {big.map(([label, v]) => (
        <div key={label} className="min-w-0 text-center">
          <dt className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{label}</dt>
          <dd className="font-jersey font-black tabular-nums leading-none mt-4px whitespace-nowrap" style={{ color: 'var(--mm-ink)', fontSize: 'clamp(14px, 9cqw, 36px)' }}>{v}</dd>
        </div>
      ))}
    </dl>
  )

  if (embedded) {
    return (
      <div className="px-16px pt-8px pb-16px lg:h-full lg:flex lg:flex-col lg:justify-center" aria-label="이날 내 기록"
        style={{ background: 'var(--mm-panel-alt)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
        <p className="t-label" style={{ color: 'var(--mm-yellow-strong)' }}>나</p>
        <div className="mt-4px flex items-center gap-16px">{stats}</div>
      </div>
    )
  }

  return (
    <section data-report-card aria-labelledby="my-last-day-title" className="px-16px pt-16px pb-16px lg:px-24px lg:pt-16px" style={cardStyle}>
      <div className="flex items-baseline justify-between gap-8px">
        <h2 id="my-last-day-title" className="t-label" style={{ color: 'var(--mm-yellow-strong)' }}>
          {shortDate(day.date)} · 나
        </h2>
      </div>

      {/* 2026-11-08: 숫자 5개(득점·리바·어시·스틸·블록). 리뉴얼 R1 (2026-10-31): 숫자 3개 + 그날 득점 순위 고리 + 승패 막대. 스틸·블록·3점·야투 글자 줄은 박스스코어로 넘겼다. */}
      <div className="mt-8px flex items-center gap-16px">
        {/* 숫자 크기는 화면 폭(vw)이 아니라 이 줄의 폭(cqw)으로 — PC 에서 카드가 좁은 왼쪽 칸에 들어가면
            화면 폭 기준 큰 글자가 다섯 칸에 안 들어가 「35」「7」이 겹쳤다(2026-11-09). */}
        <dl className="grid grid-cols-6 gap-8px sm:gap-8px flex-1 min-w-0" style={{ containerType: 'inline-size' }}>
          {big.map(([label, v]) => (
            <div key={label} className="min-w-0 text-center">
              <dt className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{label}</dt>
              <dd className="font-jersey font-black tabular-nums leading-none mt-4px whitespace-nowrap" style={{ color: 'var(--mm-ink)', fontSize: 'clamp(14px, 9cqw, 36px)' }}>{v}</dd>
            </div>
          ))}
        </dl>
      </div>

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
          className="mm-press inline-flex items-center justify-center gap-1.5 px-3 min-h-11 text-sm font-bold whitespace-nowrap"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}
        >
          <PlayCircle size={15} aria-hidden /> 내 하이라이트
        </Link>
        <Link
          href={`${base}/boxscore/${day.date}?me=1`}
          onClick={() => track('profile_click', { what: 'boxscore' })}
          className="mm-press inline-flex items-center justify-center gap-1.5 px-3 min-h-11 text-sm font-bold whitespace-nowrap"
          style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}
        >
          <ClipboardList size={15} aria-hidden /> 박스스코어
        </Link>
      </div>
    </section>
  )
}
