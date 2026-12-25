'use client'
// PlayerHighlightsPlaylist — 날짜별 sticky 헤더 플레이리스트
// - 같은 game_date 클립을 한 그룹으로 묶어 헤더 표시 (예: "2026-07-11 (토) · 3 클립")
// - 각 클립: 시각 · 상대팀 · 슛 유형 · 링크 복사
// - 현재 재생 중 강조 (mm-yellow)
import { useEffect, useMemo, useRef, useState } from 'react'
import { Pager } from '@/components/league/wallet/walletParts'

const CLIP_PAGE = 10
import { Share2, Play, HeartCrack } from 'lucide-react'
import { formatTimestamp } from '@/lib/youtube/utils'
import { SHOT_TYPE_LABEL } from '@/lib/highlights/clip'
import type { HighlightClip } from '@/lib/highlights/types'
import { shareClip } from './clipShare'
import { scrollsItself, scrollPageTo } from './feed'

interface Props {
  clips: HighlightClip[]
  currentIdx: number
  onSelect: (idx: number) => void
  /** 목록 스크롤 영역 클래스 — 생략하면 종전 그대로(자체 스크롤 55dvh/70dvh). 리그 하이라이트 피드가 덮어쓴다 */
  scrollClassName?: string
  /** 줄마다 공유 단추 숨김 — 리그 피드는 재생기 아래 「클립 공유」 하나로 모았다(2026-12-10) */
  hideShare?: boolean
}

const DAYS = ['일', '월', '화', '수', '목', '금', '토']

function formatDateHeader(date: string): string {
  const d = new Date(date + 'T00:00:00')
  if (Number.isNaN(d.getTime())) return date
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} (${DAYS[d.getDay()]})`
}

export default function PlayerHighlightsPlaylist({ clips, currentIdx, onSelect, scrollClassName, hideShare = false }: Props) {
  const listRef = useRef<HTMLDivElement>(null)

  // 쪽 나누기(2026-11-11 운영진 「목록이 세로로 너무 길다」) — 지금 재생 중인 클립이 든 쪽을 따라간다
  const [page, setPage] = useState(0)
  useEffect(() => { setPage(Math.max(0, Math.floor(currentIdx / CLIP_PAGE))) }, [currentIdx])
  useEffect(() => { if (page * CLIP_PAGE >= clips.length) setPage(0) }, [clips.length, page])
  const lo = page * CLIP_PAGE, hi = lo + CLIP_PAGE

  // 현재 재생 항목 뷰포트 스크롤
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-clip-idx="${currentIdx}"]`)
    if (!el) return
    const prefersReduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    // 목록 상자 안에서만 넘긴다 — 폰 피드처럼 상자가 스스로 넘기지 않으면 페이지를 움직이지 않는다(재생 중 화면이 밀리지 않게, 2026-12-09)
    const box = listRef.current
    if (!scrollsItself(box)) return
    const b = box.getBoundingClientRect(), r = (el as HTMLElement).getBoundingClientRect()
    const top = r.top < b.top ? box.scrollTop + r.top - b.top : r.bottom > b.bottom ? box.scrollTop + r.bottom - b.bottom : null
    if (top != null) box.scrollTo({ top, behavior: prefersReduced ? 'auto' : 'smooth' })
  }, [currentIdx])

  // 날짜별 그룹핑 (연속된 같은 date 를 한 섹션으로) — clips 는 이미 date desc 정렬됨
  const groups = useMemo(() => {
    const g: Array<{ date: string; startIdx: number; items: Array<{ clip: HighlightClip; idx: number }> }> = []
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i]
      const key = c.game_date ?? '?'
      const last = g[g.length - 1]
      if (!last || last.date !== key) g.push({ date: key, startIdx: i, items: [{ clip: c, idx: i }] })
      else last.items.push({ clip: c, idx: i })
    }
    return g
  }, [clips])


  if (clips.length === 0) {
    return (
      <div
        className="p-24px text-center text-sm rounded"
        style={{ background: 'var(--mm-panel)', border: '1px dashed var(--mm-rule)', color: 'var(--mm-muted)' }}
      >
        조건에 맞는 하이라이트가 없습니다
      </div>
    )
  }

  return (
    <div>
    <div
      ref={listRef}
      className={`${scrollClassName ?? 'max-h-[55dvh] overflow-y-auto pr-4px lg:max-h-[70dvh]'}`}
      role="listbox"
      aria-label="선수 하이라이트 플레이리스트"
    >
      {groups.filter(g => g.startIdx < hi && g.startIdx + g.items.length > lo).map((group) => (
        <div key={`${group.date}-${group.startIdx}`} className="mb-16px last:mb-0">
          <div
            className="sticky top-0 z-10 px-8px py-8px flex items-center justify-between gap-8px"
            style={{
              // 불투명 단색 — 스크롤 중 뒤 클립이 비쳐 날짜가 안 읽히던 문제도 같이 사라진다
              background: 'var(--mm-panel-alt)',
              borderBottom: '1px solid var(--mm-rule)',
            }}
          >
            <span
              className="font-bold text-xs"
              style={{ color: 'var(--mm-ink)' }}
            >
              {formatDateHeader(group.date)}
            </span>
            <span className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>
              {group.items.length} 클립
            </span>
          </div>

          <div className="space-y-8px pt-8px">
            {group.items.filter(({ idx }) => idx >= lo && idx < hi).map(({ clip: c, idx }) => {
              const active = idx === currentIdx
              const thumb = `https://i.ytimg.com/vi/${c.video_id}/mqdefault.jpg`
              const opponent = c.opponent_name
                ?? (c.home_team_name && c.away_team_name
                  ? `${c.home_team_name} vs ${c.away_team_name}`
                  : '')
              return (
                <div
                  key={c.event_id}
                  data-clip-idx={idx}
                  role="option"
                  aria-selected={active}
                  aria-label={c.is_clutch ? '클러치 슛' : undefined}
                  className="flex items-stretch gap-8px p-8px cursor-pointer transition-colors relative overflow-hidden mm-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
                  style={{
                    background: active ? 'var(--mm-yellow-soft)' : 'var(--mm-panel)',
                    border: `1px solid ${active ? 'var(--mm-yellow)' : (c.is_clutch ? 'var(--mm-live)' : 'var(--mm-rule)')}`,
                    borderLeftWidth: c.is_clutch ? '3px' : '1px',
                    borderLeftColor: c.is_clutch ? 'var(--mm-live)' : (active ? 'var(--mm-yellow)' : 'var(--mm-rule)'),
                    borderRadius: '4px',
                  }}
                  tabIndex={0}
                  onClick={() => onSelect(idx)}
                  onKeyDown={(e) => {
                    // 안에 공유·복사 버튼이 있어 항목 자체를 button 으로 바꿀 수 없다 — 키보드로도 고를 수 있게
                    if (e.target !== e.currentTarget) return
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(idx) }
                  }}
                >
                  <div className="relative shrink-0" style={{ width: '96px' }}>
                    <div className="w-full aspect-video overflow-hidden rounded" style={{ background: '#000' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={thumb}
                        alt=""
                        loading="lazy"
                        className="w-full h-full object-cover"
                        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
                      />
                    </div>
                    {active && (
                      <span
                        aria-hidden
                        className="absolute inset-0 flex items-center justify-center"
                        style={{ background: 'rgba(0,0,0,0.35)', borderRadius: '4px' }}
                      >
                        <Play size={20} style={{ color: 'var(--mm-yellow)' }} fill="currentColor" />
                      </span>
                    )}
                    <span
                      aria-hidden
                      className="absolute bottom-1 left-1 inline-block w-1.5 h-1.5 rounded-full"
                      style={{ background: c.team_color, boxShadow: '0 0 0 1px rgba(0,0,0,0.4)' }}
                    />
                  </div>

                  <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                    <div className="flex items-center gap-8px flex-wrap">
                      <span
                        className="text-xs font-bold px-1.5 py-0.5"
                        style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink-soft)', border: '1px solid var(--mm-rule)', borderRadius: '3px' }}
                      >
                        {SHOT_TYPE_LABEL[c.shot_type] ?? c.shot_type}
                      </span>
                      {c.points >= 3 && (
                        <span
                          className="text-xs font-bold px-1.5 py-0.5"
                          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: '3px' }}
                        >
                          +{c.points}
                        </span>
                      )}
                      {c.is_clutch && (
                        <span
                          className="inline-flex items-center gap-0.5 text-xs font-bold px-1.5 py-0.5"
                          style={{ background: 'var(--mm-live-bg)', color: '#fff', borderRadius: '3px' }}
                          aria-label="클러치 슛"
                          title="경기 마지막 2분 · 3점차 이내 접전 상황의 슛"
                        >
                          <HeartCrack size={14} aria-hidden />
                          클러치
                        </span>
                      )}
                      <span className="text-xs font-mono" style={{ color: 'var(--mm-muted)' }}>
                        {formatTimestamp(c.video_timestamp)}
                      </span>
                    </div>
                    {c.assist_player_name && (
                      <div className="text-xs leading-tight" style={{ color: 'var(--mm-muted)' }}>
                        <span className="font-bold">어시</span>{' '}
                        <span style={{ color: 'var(--mm-ink-soft)' }}>
                          {c.assist_player_number ? `#${c.assist_player_number} ` : ''}{c.assist_player_name}
                        </span>
                            </div>
                    )}
                    <div className="flex items-center justify-between gap-8px">
                      {/* 상대 이름(대회)만 있으면 「vs 상대」, 리그는 「홈 vs 원정」 그대로 — 앞에 vs 를 또 붙이면 「vs A vs B」가 됐다(2026-11-08) */}
                      <span className="text-xs" style={{ color: 'var(--mm-muted)', wordBreak: 'keep-all' }}>
                        {opponent ? <>{c.opponent_name ? 'vs ' : ''}<span style={{ color: 'var(--mm-ink-soft)' }}>{opponent}</span></> : ''}
                      </span>
                      {!hideShare && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); shareClip(c, 'highlights_player_clip') }}
                          className="inline-flex items-center justify-center min-h-11 min-w-11 cursor-pointer transition-colors"
                          style={{ background: 'transparent', color: 'var(--mm-muted)', border: 'none' }}
                          aria-label="이 클립 공유 — 링크를 열면 바로 재생"
                        >
                          <Share2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
      <Pager page={page} total={clips.length} size={CLIP_PAGE} onChange={p => { setPage(p); const box = listRef.current; if (scrollsItself(box)) box.scrollTo({ top: 0 }); else scrollPageTo(box) }} />
    </div>
  )
}
