'use client'
// 하이라이트 첫 화면의 날짜 카드 (2026-12-05 운영진 「핵심만」 1단계).
//   · 맨 위 = 가장 최근 경기일 큰 카드 한 장(옛 「바로 재생」 칸 자리 — 한 달에 6번 눌렸다)
//   · 그 아래 = 재생할 수 있는 날만, 10개씩 쪽 번호. 「영상 없음」·「기록 대기 중」 카드는 운영진에게만.
//   · 카드에는 날짜와 클립 수만(경기 영상 n/n · 팀 승패 칩은 경기 탭에 있다).
//   · 누름 측정 `highlight_day_card`(latest 1 = 맨 위 큰 카드).
import Link from 'next/link'
import { useState } from 'react'
import { track } from '@vercel/analytics'
import { Film, PlayCircle, Clock, VideoOff, ChevronRight } from 'lucide-react'
import { EmptyState } from '@/components/league/ui'
import { Pager } from '@/components/league/wallet/walletParts'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { formatFeedDate } from './feedFormat'
import type { HighlightRound } from '@/lib/highlights/types'

const PAGE = 10
const cardStyle: React.CSSProperties = { background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)' }
const hit = (latest: boolean) => { try { track('highlight_day_card', { latest: latest ? 1 : 0 }) } catch { /* ignore */ } }

function Thumb({ id, big, ready, clips, Icon }: { id: string | null; big?: boolean; ready: boolean; clips: number; Icon: typeof PlayCircle }) {
  return (
    <div className={`relative aspect-video overflow-hidden shrink-0 self-center m-2 mr-0 ${big ? 'w-36 sm:w-56' : 'w-28'}`}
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

export default function DayCardList({ hl, rounds }: { hl: string; rounds: HighlightRound[] }) {
  const { isEditMode } = useLeagueEditMode()
  const [page, setPage] = useState(0)
  const ready = rounds.filter(r => r.status === 'ready')
  const latest = ready[0] ?? null
  // 회원 = 재생할 수 있는 날만 · 운영진 = 영상 없음·기록 대기 중인 날도(할 일이 보이게)
  const rest = (isEditMode ? rounds : ready).filter(r => r !== latest)

  if (!latest && rest.length === 0) {
    return <EmptyState icon={Film} title="아직 하이라이트가 없어요" description="경기 영상과 기록이 올라오면 날짜가 보여요" />
  }
  const shown = rest.slice(page * PAGE, page * PAGE + PAGE)

  return (
    <div className="space-y-3 lg:space-y-4">
      {latest && (
        <Link href={`${hl}?date=${latest.date}`} scroll onClick={() => hit(true)}
          className="group flex items-stretch overflow-hidden mm-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
          style={cardStyle}
          aria-label={`최근 경기 ${formatFeedDate(latest.date, true)} 하이라이트 (${latest.clips_count}개 클립)`}>
          <Thumb id={latest.thumb_video_id ?? null} big ready clips={latest.clips_count} Icon={PlayCircle} />
          <div className="p-3 space-y-1 flex-1 min-w-0 self-center">
            <div className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>최근 경기</div>
            <div className="font-black text-lg sm:text-xl leading-tight whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{formatFeedDate(latest.date, true)}</div>
            <p className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>
              클립 <b className="tabular-nums" style={{ color: 'var(--mm-ink)' }}>{latest.clips_count}개</b>
            </p>
          </div>
          <ChevronRight size={20} aria-hidden className="self-center mr-2 shrink-0" style={{ color: 'var(--mm-muted)' }} />
        </Link>
      )}

      {rest.length > 0 && (
        <div>
          <h2 className="text-sm font-black mb-2" style={{ color: 'var(--mm-ink-soft)' }}>지난 경기</h2>
          <div className="grid gap-2 sm:gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map(r => {
              const isReady = r.status === 'ready'
              const pendingRecord = r.status === 'pending_record'
              const inner = (
                <>
                  <Thumb id={r.thumb_video_id ?? null} ready={isReady} clips={r.clips_count} Icon={isReady ? PlayCircle : pendingRecord ? Clock : VideoOff} />
                  <div className="p-3 space-y-1 flex-1 min-w-0 self-center">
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
                <Link key={r.date} href={`${hl}?date=${r.date}`} scroll onClick={() => hit(false)}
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
