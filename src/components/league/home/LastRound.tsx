'use client'
// 홈 「지난 토요일」 (리뉴얼 2단계, 2026-10-12) — 기록이 있는 최근 경기일 하루.
//   (2026-10-14 홈 통합 개편) 종전엔 「그날 팀 성적」(승패 막대) 카드와 「경기 목록」 카드가 따로 있었고,
//   아래 「최근 라운드」 첫 카드가 같은 날 팀 성적을 한 번 더 보였다 → 카드 하나로 합쳤다.
//   · 팀 성적은 한 팀 한 줄(승·패·무 글자 + 득실) — 큰 막대 3줄이 세로를 가장 많이 먹었다.
//   (2026-12-05 「핵심만」) 경기별 타일·「전체 일정 보기」를 뺐다 — 날짜 · 나 · 팀별 승패 · [박스스코어][하이라이트]만.
//   누름은 Vercel 이벤트 `home_click`(what = boxscore·highlights·my_highlights)으로 잰다.
// 데이터는 홈 묶음 캐시(computeRecentRounds)의 첫 라운드다 — 새 요청이 없다.
import Link from 'next/link'
import { track } from '@vercel/analytics'
import { ClipboardList, PlayCircle } from 'lucide-react'
import SectionCard from '@/components/league/ui/SectionCard'
import { RecordBar, MarginFigure } from '@/components/league/ui/viz'
import type { RoundSummary } from './roundTypes'
import MyLastDay from './MyLastDay'
import { useHomeMe } from './HomeMeContext'

function dayEyebrow(date: string): string {
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  if (date === today) return '오늘'
  const d = new Date(date + 'T00:00:00')
  const ageDays = (Date.parse(today) - Date.parse(date)) / 86_400_000
  // 요일은 그날 날짜에서 — 동호회마다 경기 요일이 다르다(2026-11-10 플랫폼화)
  return ageDays <= 7 ? `지난 ${'일월화수목금토'[d.getDay()]}요일` : '최근 경기일'
}

/** 그날 팀 성적 — 리뉴얼 R1(2026-10-31): 「4승 2패 +15」 글자 → 팀마다 승패 막대(RecordBar) + 득실(MarginFigure).
 *  운영진 원칙 「그림은 숫자를 대신할 때만」 — 막대 칸 안에 「4승」 글자가 들어가므로 따로 숫자를 겹치지 않는다. */
function DayTeams({ teams }: { teams: RoundSummary['teams'] }) {
  if (teams.length === 0) return null
  return (
    // 막대 칸 최소 7rem — 승·패·무 세 칸(칸마다 최소 2.25rem)이 다 들어가야 한다. 360px 에서 「1무」가 잘려 안 보였다(2026-11-08)
    <ul aria-label="그날 팀 성적" className="px-16px lg:px-24px py-16px grid items-center gap-x-8px sm:gap-x-16px gap-y-8px border-t border-[color:var(--mm-rule)] lg:border-t-0" style={{ gridTemplateColumns: 'auto auto minmax(6.75rem, 1fr) auto' }}>
      {teams.map((t, i) => (
        <li key={t.key} className="contents">{/* 세 줄이 한 격자를 나눠 써 막대 폭이 같다 — 팀 이름 길이에 따라 막대가 줄어 4승이 3승보다 짧아 보였다(2026-11-24) */}
          {/* 그날 순위 배지(2026-11-04) — 박스스코어·경기 탭과 같은 금·은·동. 종전엔 1위에만 트로피 */}
          <span className="t-num inline-flex items-center justify-center h-6 min-w-8 px-1 text-xs font-bold"
            style={{ ...(dayRank(teams, i) <= 3 ? { background: `var(--rank-${dayRank(teams, i)}-bg)`, color: `var(--rank-${dayRank(teams, i)}-fg)` } : { background: 'var(--mm-panel-alt)', color: 'var(--mm-muted)' }), borderRadius: 'var(--mm-radius-chip)' }}>
            {dayRank(teams, i)}위
          </span>
          <span className="min-w-0 whitespace-nowrap font-black text-sm" style={{ color: 'var(--mm-ink)' }} title={t.name}>
            {t.name}
          </span>
          <RecordBar wins={t.wins} losses={t.losses} draws={t.draws} height={24} />
          <MarginFigure ptsFor={t.ptsFor} ptsAgainst={t.ptsAgainst} size="sm" />
        </li>
      ))}
    </ul>
  )
}

/** 공동 순위 — teams 는 이미 승률 → 득실 순(dayRecord.ts compareDayTeams) */
function dayRank(teams: RoundSummary['teams'], i: number): number {
  const key = (t: RoundSummary['teams'][number]) => `${(t.wins / Math.max(1, t.wins + t.losses + t.draws)).toFixed(4)}|${t.ptsFor - t.ptsAgainst}`
  return teams.findIndex(t => key(t) === key(teams[i])) + 1
}

export function LastRoundTimeline({ round, orgSlug, leagueId }: { round: RoundSummary; orgSlug: string; leagueId: string }) {
  const { day } = useHomeMe()
  const games = round.games ?? []
  const base = `/league/${orgSlug}/${leagueId}`
  // 개인 데이터가 같은 날짜일 때만 표시 — 다른 날 기록으로 엉뚱한 칸을 칠하지 않는다
  const mine = day && day.date === round.date ? day.gameIds : null
  const myCount = mine ? games.filter(g => mine.has(g.id)).length : 0

  // 홈 「핵심만」 1단계(2026-12-05 운영진): 접힌 경기별 타일·「전체 일정 보기」·머리의 작은 「내 하이라이트」 링크를 뺐다.
  //   경기별 스코어는 박스스코어 첫 화면에 늘 펼쳐져 있고, 일정은 아래 메뉴 「경기」가 맡는다.
  //   내가 뛴 날이면 노란 단추가 곧 「내 하이라이트」(박스스코어 ?hl=mine — iPhone 은 사용자 탭 안에서만 재생).
  const hlHref = myCount > 0 ? `${base}/boxscore/${round.date}?hl=mine` : `${base}/highlights/${round.date}`

  return (
    // PC(lg↑, 2026-12-26 운영진 「PC 에서도 단추가 모바일 같다」): 두 단추 = 머리 줄 오른쪽 끝 글자 폭만큼 · 아래는 [나 | 팀별 승패] 두 칸. 폰은 그대로.
    <SectionCard variant="stack" pad="none" className="lg:relative" ariaLabel={`${round.weekLabel} 경기 결과`}>
      <header className="px-16px lg:px-24px pt-16px pb-16px lg:border-b lg:border-[color:var(--mm-rule)]">
        <p className="t-label" style={{ color: 'var(--mm-yellow-strong)' }}>{dayEyebrow(round.date)}</p>
        {/* 날짜 제목과 경기 수는 붙여 둔다 — 폰에서도 오른쪽 끝으로 밀면 따로 노는 글자로 보였다 */}
        <div className="flex flex-wrap items-baseline justify-start gap-x-16px gap-y-4px mt-4px">
          <h2 className="font-black break-keep whitespace-nowrap" style={{ color: 'var(--mm-ink)', fontSize: 'clamp(22px, 6vw, 26px)', lineHeight: 1.15 }}>
            {round.weekLabel}
          </h2>
          <span className="t-label whitespace-nowrap">
            {round.gamesCount}경기{myCount > 0 ? ` · 내 경기 ${myCount}` : ''}
          </span>
        </div>
      </header>

      <div className="lg:flex lg:items-stretch">
        {/* 「지난 토요일 나」를 이 카드 안으로(2026-11-09 운영진 — 최근 기록 한 곳에서). 회원·그날 기록이 없으면 그리지 않는다 */}
        <div className="px-16px pb-16px empty:hidden lg:flex-1 lg:min-w-0 lg:pl-24px lg:pr-0 lg:py-16px">
          {(!day || day.date === round.date) && <MyLastDay base={base} embedded />}
        </div>
        <div className="lg:flex-1 lg:min-w-0 lg:self-center">
          <DayTeams teams={round.teams} />
        </div>
      </div>

      <div className="px-16px py-16px grid grid-cols-2 gap-8px border-t border-[color:var(--mm-rule)] lg:absolute lg:top-0 lg:right-0 lg:flex lg:border-t-0 lg:px-24px lg:pt-24px">
        <Link
          href={`${base}/boxscore/${round.date}${myCount > 0 ? '?me=1' : ''}`}
          onClick={() => track('home_click', { what: 'boxscore' })}
          className="mm-press inline-flex items-center justify-center gap-1.5 min-h-11 px-3 lg:px-5 text-sm font-bold whitespace-nowrap hover:brightness-95"
          style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}
        >
          <ClipboardList size={14} aria-hidden />
          박스스코어
        </Link>
        <Link
          href={hlHref}
          onClick={() => track('home_click', { what: myCount > 0 ? 'my_highlights' : 'highlights' })}
          className="mm-press inline-flex items-center justify-center gap-1.5 min-h-11 px-3 lg:px-5 text-sm font-bold whitespace-nowrap hover:brightness-95"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-yellow)', borderRadius: 'var(--mm-radius-ctl)' }}
        >
          <PlayCircle size={14} aria-hidden />
          {myCount > 0 ? '내 하이라이트' : '하이라이트'}
        </Link>
      </div>
    </SectionCard>
  )
}
