'use client'
// 하이라이트 첫 화면의 날짜 카드 (2026-12-05 운영진 「핵심만」 1단계).
//   · 맨 위 = 가장 최근 경기일 큰 카드 한 장(옛 「바로 재생」 칸 자리 — 한 달에 6번 눌렸다)
//   · 그 아래 = 재생할 수 있는 날만, 10개씩 쪽 번호. 「영상 없음」·「기록 대기 중」 카드는 운영진에게만.
//   · 카드에는 날짜와 클립 수만(경기 영상 n/n · 팀 승패 칩은 경기 탭에 있다).
//   · 내 클립 합침(2026-12-06 운영진 「내 클립과 최근 경기가 같은 날이라 두 장」): 최근 경기일에 내 클립이 있으면
//     큰 카드 아래에 [내 클립 N개][전체 N개] 두 단추 · 없으면 카드 통째로 그날 전체 클립.
//   · 누름 측정 `highlight_day_card`(latest 1 = 맨 위 큰 카드).
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { track } from '@vercel/analytics'
import { Film, PlayCircle, Clock, VideoOff, ChevronRight } from 'lucide-react'
import { EmptyState } from '@/components/league/ui'
import { Pager } from '@/components/league/wallet/walletParts'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { formatFeedDate } from './feedFormat'
import { DateOrderToggle, useDayListOrder } from '@/components/highlights/dateOrder'
import { readSeen, writeSeen } from './MyClipsCard'
import type { HighlightRound } from '@/lib/highlights/types'

const PAGE = 10
const cardStyle: React.CSSProperties = { background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }
const hit = (latest: boolean) => { try { track('highlight_day_card', { latest: latest ? 1 : 0 }) } catch { /* ignore */ } }

function Thumb({ id, big, ready, clips, Icon }: { id: string | null; big?: boolean; ready: boolean; clips: number; Icon: typeof PlayCircle }) {
  return (
    <div data-film-thumb className={`relative aspect-video overflow-hidden shrink-0 self-center m-8px mr-0 ${big ? 'w-28 sm:w-56' : 'w-28'}`}
      style={{ background: 'var(--mm-panel-alt)', opacity: ready ? 1 : 0.6 }}>
      {id && (
        // eslint-disable-next-line @next/next/no-img-element -- YouTube 썸네일(외부 호스트)
        <img src={`https://i.ytimg.com/vi/${id}/mqdefault.jpg`} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
      )}
      <span className="absolute inset-0 flex items-center justify-center" style={{ background: id ? 'rgba(0,0,0,0.25)' : undefined }} aria-hidden>
        <Icon strokeWidth={1.75} style={{ color: ready ? 'var(--mm-yellow)' : 'var(--mm-muted)' }}
          className={`w-8 h-8 ${big ? 'sm:w-10 sm:h-10' : ''} ${ready ? 'transition-transform group-hover:scale-110 drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)]' : ''}`} />
      </span>
      {ready && (
        <span className="absolute bottom-1 right-1 text-xs font-bold px-1.5 py-0.5 tabular-nums whitespace-nowrap"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-chip)' }}>
          {clips}클립
        </span>
      )}
    </div>
  )
}

function LatestText({ date, clips }: { date: string; clips: number }) {
  return (
    <div className="p-16px space-y-4px flex-1 min-w-0 self-center">
      <div className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>최근 경기</div>
      <div className="font-black text-base sm:text-xl leading-tight whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{formatFeedDate(date, true)}</div>
      <p className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>
        클립 <b className="tabular-nums" style={{ color: 'var(--mm-ink)' }}>{clips}개</b>
      </p>
    </div>
  )
}

export type MyLatest = { leagueId: string; meId: string; date: string; count: number }

export default function DayCardList({ hl, rounds, mine = null }: { hl: string; rounds: HighlightRound[]; mine?: MyLatest | null }) {
  const { isEditMode } = useLeagueEditMode()
  const [page, setPage] = useState(0)
  const ready = rounds.filter(r => r.status === 'ready')
  const latest = ready[0] ?? null
  // 최근 경기일에 내 클립이 있을 때만 두 단추
  const myHere = mine && latest && mine.date === latest.date && mine.count > 0 ? mine : null
  const [isNew, setIsNew] = useState(false)
  useEffect(() => {
    if (!myHere) return
    const seen = readSeen(myHere.leagueId)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 브라우저 저장소는 마운트 뒤에만 읽을 수 있다
    setIsNew(seen !== undefined && (seen === null || seen < myHere.date))
  }, [myHere])
  // 회원 = 재생할 수 있는 날만 · 운영진 = 영상 없음·기록 대기 중인 날도(할 일이 보이게)
  const restDesc = (isEditMode ? rounds : ready).filter(r => r !== latest)
  // 지난 경기 날짜 순서(2026-12-14 운영진) — 맨 위 「최근 경기」 큰 카드는 그대로
  const [order, setOrder] = useDayListOrder()
  const rest = order === 'asc' ? [...restDesc].sort((a, b) => a.date.localeCompare(b.date)) : restDesc

  if (!latest && rest.length === 0) {
    return <EmptyState icon={Film} title="아직 하이라이트가 없어요" description="경기 영상과 기록이 올라오면 날짜가 보여요" />
  }
  const shown = rest.slice(page * PAGE, page * PAGE + PAGE)

  return (
    <div className="space-y-24px">
      {latest && !myHere && (
        <Link data-film-open={latest.date} href={`${hl}?date=${latest.date}`} scroll onClick={() => hit(true)}
          className="group flex items-stretch overflow-hidden mm-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
          style={cardStyle}
          aria-label={`최근 경기 ${formatFeedDate(latest.date, true)} 하이라이트 (${latest.clips_count}개 클립)`}>
          <Thumb id={latest.thumb_video_id ?? null} big ready clips={latest.clips_count} Icon={PlayCircle} />
          <LatestText date={latest.date} clips={latest.clips_count} />
          <ChevronRight size={20} aria-hidden className="self-center mr-8px shrink-0" style={{ color: 'var(--mm-muted)' }} />
        </Link>
      )}
      {latest && myHere && (
        <div data-film-card className="overflow-hidden lg:flex lg:items-center" style={{ ...cardStyle, border: '2px solid var(--mm-yellow)' }}>
          <div className="flex items-stretch lg:flex-1 lg:min-w-0">
            <Thumb id={latest.thumb_video_id ?? null} big ready clips={latest.clips_count} Icon={PlayCircle} />
            <LatestText date={latest.date} clips={latest.clips_count} />
          </div>
          <div className="p-8px pt-0 lg:w-80 lg:shrink-0 lg:p-0 lg:mr-24px"><div className="mm-seg-full gap-8px">
            <Link data-film-open={latest.date} href={`${hl}?date=${latest.date}&player=${encodeURIComponent(myHere.meId)}`} scroll
              onClick={() => { writeSeen(myHere.leagueId, myHere.date); try { track('highlight_day_card', { latest: 1, mine: 1 }) } catch { /* ignore */ } }}
              className="mm-press relative min-h-11 px-2 inline-flex items-center justify-center gap-1 text-sm font-bold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
              style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}
              aria-label={`내 클립 ${myHere.count}개 보기${isNew ? ', 새 클립' : ''}`}>
              {isNew && <span className="w-2 h-2 rounded-full shrink-0" style={{ background: 'var(--mm-live-bg)' }} aria-hidden />}
              내 클립 <span className="tabular-nums">{myHere.count}개</span>
            </Link>
            <Link data-film-open={latest.date} href={`${hl}?date=${latest.date}`} scroll onClick={() => hit(true)}
              className="mm-press min-h-11 px-2 inline-flex items-center justify-center gap-1 text-sm font-bold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
              style={{ background: 'var(--mm-panel)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}
              aria-label={`그날 전체 클립 ${latest.clips_count}개 보기`}>
              전체 <span className="tabular-nums">{latest.clips_count}개</span>
            </Link>
          </div></div>
        </div>
      )}

      {rest.length > 0 && (
        <div>
          <div className="flex items-center justify-between gap-8px mb-8px">
            <h2 className="text-sm font-black whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>지난 경기</h2>
            {rest.length > 1 && <DateOrderToggle order={order} onChange={o => { setOrder(o); setPage(0) }} />}
          </div>
          <div className="grid gap-8px sm:gap-16px sm:grid-cols-2 lg:grid-cols-3">
            {shown.map(r => {
              const isReady = r.status === 'ready'
              const pendingRecord = r.status === 'pending_record'
              const inner = (
                <>
                  <Thumb id={r.thumb_video_id ?? null} ready={isReady} clips={r.clips_count} Icon={isReady ? PlayCircle : pendingRecord ? Clock : VideoOff} />
                  <div className="p-16px space-y-4px flex-1 min-w-0 self-center">
                    <div className="font-black text-base leading-tight whitespace-nowrap" style={{ color: isReady ? 'var(--mm-ink)' : 'var(--mm-ink-soft)' }}>
                      {formatFeedDate(r.date, true)}
                    </div>
                    <p className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>
                      {isReady ? <>클립 <b className="tabular-nums" style={{ color: 'var(--mm-ink)' }}>{r.clips_count}개</b></> : pendingRecord ? '기록 대기 중' : '영상 없음'}
                    </p>
                  </div>
                </>
              )
              return isReady ? (
                <Link key={r.date} data-film-open={r.date} href={`${hl}?date=${r.date}`} scroll onClick={() => hit(false)}
                  className="group flex overflow-hidden mm-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                  style={cardStyle} aria-label={`${formatFeedDate(r.date, true)} 하이라이트 재생 (${r.clips_count}개 클립)`}>
                  {inner}
                </Link>
              ) : (
                <div key={r.date} className="flex overflow-hidden" style={cardStyle}>{inner}</div>
              )
            })}
          </div>
          <Pager page={page} total={rest.length} size={PAGE} onChange={setPage} />
        </div>
      )}
    </div>
  )
}
