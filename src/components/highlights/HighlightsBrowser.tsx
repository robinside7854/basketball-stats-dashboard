'use client'
// HighlightsBrowser — 라운드 상세 페이지의 최상위 client 컨트롤러
// 역할:
//   - URL 쿼리(?player=X&type=... &clip=N) → 필터 · 재생 인덱스 반영 (공유 URL)
//   - 필터 적용 → HighlightsPlayer / HighlightsPlaylist 에 전달
//   - 자동재생 토글 상태 소유
import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { Link2 } from 'lucide-react'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import HighlightsPlayer, { type HighlightsPlayerHandle } from './HighlightsPlayer'
import ImmersivePlayButton from './ImmersivePlayButton'
import HighlightsPlaylist from './HighlightsPlaylist'
import HighlightsFilterBar, { type FilterState, type FilterCounts } from './HighlightsFilterBar'
import { categoryOfType, clipMatchesCategory, hiddenByDefault, parseShotCategory, SHOT_CATEGORY_OPTIONS, type HighlightFilterCategory, type ShotCategory } from '@/lib/highlights/clip'
import { availabilityCounts, availabilityCountsBy, gameQuarterLabel } from '@/lib/highlights/crossFilter'
import { shortenUrl } from '@/lib/shortUrl'
import ClipShareButton from './ClipShareButton'
import CollectionShareButton from './CollectionShareButton'
import { SHARE_CLIP_PARAM, sharedCategoryFor, collectionTitle, shareDateLabel } from './clipShare'
import ShortformMarkButton, { useShortformMarks } from './ShortformMarkButton'
import { DateOrderToggle, orderClipsByDate, orderParam, spansDays, useStoredOrder, type DateOrder } from './dateOrder'
import { FEED_LIST_COL, FEED_LIST_SCROLL, FEED_PLAYER_COL, replaceFeedUrl, scrollToPlayer, type HighlightsFeedOptions } from './feed'
import type { HighlightClip, HighlightRoundDetail, HighlightGameQuarterOption } from '@/lib/highlights/types'

interface Props {
  detail: HighlightRoundDetail
  teamSectionLabel?: string       // 팀 칩 섹션 라벨 — 리그: '팀'(기본) · 대회: '상대'
  hideCategories?: ShotCategory[] // 숨길 슛 유형 (대회: ['andones'])
  clutchTitle?: string            // 클러치 chip tooltip (리그/대회 정의 다름)
  /** 리그 하이라이트 피드 전용 — 생략하면 종전 모양·동작 그대로 (파란날개 대회 화면) */
  feed?: HighlightsFeedOptions
}

// URL 쿼리 → 필터 카테고리 · SHOT_CATEGORY_OPTIONS 6종(parseShotCategory) + 컨텍스트 'clutch'
function parseCategory(v: string | null): HighlightFilterCategory | null {
  if (v === 'clutch') return 'clutch'
  return parseShotCategory(v)
}

// 아래 축별 술어와 같은 판정 — 공유 링크 첫 화면 계산용
function passesFilter(c: HighlightClip, f: FilterState): boolean {
  if (f.teamId && c.team_id !== f.teamId) return false
  if (f.playerId && c.player_id !== f.playerId) return false
  if (f.quarter != null && c.game_quarter !== f.quarter) return false
  if (!f.category) return !hiddenByDefault(c)
  if (f.category === 'clutch') return !!c.is_clutch
  return clipMatchesCategory(c, f.category)
}

export default function HighlightsBrowser({ detail, teamSectionLabel, hideCategories, clutchTitle, feed }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  // URL 초기값으로 상태 초기화 (라운드 로드 시 1회)
  // 공유 링크(e=기록 번호)로 왔으면 그 클립을 고르고 바로 재생한다 — 필터에 걸려 안 보이면 필터를 푼다(2026-12-10)
  const [init] = useState(() => {
    const q = Number(searchParams.get('q'))
    const n = Number(searchParams.get('clip'))
    let f: FilterState = {
      teamId: searchParams.get('team') || null,
      playerId: searchParams.get('player') || null,
      category: parseCategory(searchParams.get('type')),
      // 리그 피드에는 쿼터 필터가 없다(2026-12-12 운영진 삭제) — 옛 링크의 q= 도 무시
      quarter: !feed && Number.isFinite(q) && q > 0 ? q : null,
    }
    let idx = Number.isFinite(n) && n > 0 ? n : 0
    const order = feed ? orderParam(searchParams) : 'desc'
    const list = orderClipsByDate(detail.clips, order)
    const ev = searchParams.get(SHARE_CLIP_PARAM)
    const shared = ev ? list.find(c => String(c.event_id) === ev) : undefined
    if (shared) {
      if (!passesFilter(shared, f)) f = { teamId: null, playerId: null, category: sharedCategoryFor(shared), quarter: null }
      idx = Math.max(0, list.filter(c => passesFilter(c, f)).findIndex(c => c === shared))
    }
    return { filter: f, idx, autoStart: !!shared, order }
  })
  const [filter, setFilter] = useState<FilterState>(init.filter)
  const [currentIdx, setCurrentIdx] = useState<number>(init.idx)
  // 날짜 순서(여러 날이 섞인 베스트샷·숏폼 「전체」 — 2026-12-14 운영진) — 바꾸면 첫 클립부터
  const [order, setOrder] = useState<DateOrder>(init.order)
  const changeOrder = useCallback((o: DateOrder) => { setOrder(o); setCurrentIdx(0) }, [])
  const multiDay = !!feed && spansDays(detail.clips)
  useStoredOrder(searchParams, o => { if (multiDay) changeOrder(o) })
  const orderedClips = useMemo(() => orderClipsByDate(detail.clips, order), [detail.clips, order])

  // ── 축별 술어 (교차 필터링의 기본 단위) ────────────────────────
  // 각 축의 선택지 개수를 셀 때 "자기 축"만 빼고 나머지를 적용한다.
  const matchTeam     = useCallback((c: HighlightClip) => !filter.teamId   || c.team_id === filter.teamId, [filter.teamId])
  const matchPlayer   = useCallback((c: HighlightClip) => !filter.playerId || c.player_id === filter.playerId, [filter.playerId])
  const matchQuarter  = useCallback((c: HighlightClip) => filter.quarter == null || c.game_quarter === filter.quarter, [filter.quarter])
  const matchCategory = useCallback((c: HighlightClip) => {
    if (!filter.category) return !hiddenByDefault(c)   // 스틸은 「스틸」 필터에서만(2026-11-24 · 12-20 수비 칸을 둘로)
    if (filter.category === 'clutch') return !!c.is_clutch
    return clipMatchesCategory(c, filter.category)
  }, [filter.category])

  // 필터 적용 — clutch 는 shot_type 무관 컨텍스트 필터 (is_clutch 체크)
  const filteredClips = useMemo(
    () => orderedClips.filter(c => matchTeam(c) && matchPlayer(c) && matchCategory(c) && matchQuarter(c)),
    [orderedClips, matchTeam, matchPlayer, matchCategory, matchQuarter],
  )

  // 쿼터 옵션 — 클립에 game_quarter 가 있을 때만 생성 (리그는 미설정 → 빈 배열 → 섹션 숨김)
  const quarterOptions = useMemo<HighlightGameQuarterOption[]>(() => {
    if (feed) return []   // 리그 피드 = 쿼터 필터 없음(2026-12-12 운영진)
    const seen = new Map<number, number>()
    for (const c of detail.clips) {
      if (c.game_quarter == null) continue
      seen.set(c.game_quarter, (seen.get(c.game_quarter) ?? 0) + 1)
    }
    return [...seen.keys()]
      .sort((a, b) => a - b)
      .map(q => ({ quarter: q, label: gameQuarterLabel(q), count: seen.get(q) ?? 0 }))
  }, [detail.clips, feed])

  // ── 교차 필터 개수 — 각 축은 자기 자신을 제외한 나머지 필터만 반영 ──
  const counts = useMemo<FilterCounts>(() => {
    const categoryMatchers: Record<string, (c: HighlightClip) => boolean> = {
      clutch: c => !!c.is_clutch,
    }
    for (const o of SHOT_CATEGORY_OPTIONS) {
      categoryMatchers[o.key] = c => clipMatchesCategory(c, o.key)
    }
    return {
      teams:      availabilityCounts(detail.clips, [matchPlayer, matchCategory, matchQuarter], c => c.team_id),
      players:    availabilityCounts(detail.clips, [matchTeam, matchCategory, matchQuarter], c => c.player_id),
      quarters:   availabilityCounts(detail.clips, [matchTeam, matchPlayer, matchCategory], c => c.game_quarter),
      categories: availabilityCountsBy(detail.clips, [matchTeam, matchPlayer, matchQuarter], categoryMatchers),
    }
  }, [detail.clips, matchTeam, matchPlayer, matchCategory, matchQuarter])

  // 필터 변경 시 인덱스 리셋 (필터 결과 밖으로 튈 위험)
  useEffect(() => {
    if (currentIdx >= filteredClips.length) setCurrentIdx(0)
  }, [filteredClips.length, currentIdx])

  // URL 동기화 (replace — 히스토리 오염 방지)
  useEffect(() => {
    const params = new URLSearchParams()
    if (filter.teamId) params.set('team', filter.teamId)
    if (filter.playerId) params.set('player', filter.playerId)
    if (filter.category) params.set('type', filter.category)
    if (filter.quarter != null) params.set('q', String(filter.quarter))
    if (currentIdx > 0) params.set('clip', String(currentIdx))
    if (order === 'asc') params.set('order', 'asc')
    if (feed) { replaceFeedUrl(params, feed.preserveParams); return }
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [filter, currentIdx, order, pathname, router, feed])

  const onSelectIdx = useCallback((idx: number) => setCurrentIdx(idx), [])
  // 폰에서 목록의 클립을 누르면 재생기로 올라간다(2026-12-09 운영진 — 재생기가 위에 있어 눌러도 안 보였다)
  const playerColRef = useRef<HTMLDivElement | null>(null)
  const onListSelect = useCallback((idx: number) => { setCurrentIdx(idx); scrollToPlayer(playerColRef.current) }, [])

  // 피드 전용 「전체화면 연속 재생」 — 열려 있는 동안 고정(sticky) 칸의 z-index 를 올려
  // 무대(fixed)가 하단 탭바·상단 바 위로 올라오게 한다 (z-[5] 칸이 쌓임 맥락을 만든다)
  const playerHandleRef = useRef<HighlightsPlayerHandle | null>(null)
  const [immersiveOpen, setImmersiveOpen] = useState(false)
  const shortform = useShortformMarks()

  // 공유 링크 — 현재 필터/클립 상태가 반영된 페이지 URL 을 shortener 로 축약해 클립보드에 복사.
  // 카카오톡·SNS 공유 시 URL 이 짧아져 붙여넣기 편의성 향상.
  const shareShort = useCallback(async () => {
    if (typeof window === 'undefined') return
    const short = await shortenUrl(window.location.href, {
      source: 'highlights_round',
      date: detail.date,
    })
    try {
      await navigator.clipboard.writeText(short)
      const label = short.includes('/h/')
        ? `짧은 링크 복사됨: /h/${short.split('/h/')[1] ?? ''}`
        : '링크 복사됨'
      toast.success(label)
    } catch {
      toast.error('링크 복사 실패')
    }
  }, [detail.date])

  return (
    <div className="space-y-3">
      {/* 공유 링크 버튼 — 파란날개 화면만. 리그 피드는 재생기 아래 「클립 공유」(2026-12-10) */}
      {!feed && (
      <div className="flex justify-end">
        <button
          type="button"
          onClick={shareShort}
          className="mm-press inline-flex items-center gap-1.5 min-h-11 px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
          style={{
            background: 'var(--mm-panel)',
            color: 'var(--mm-ink-soft)',
            border: '1px solid var(--mm-rule)',
            borderRadius: 'var(--mm-radius-ctl)',
          }}
          aria-label="현재 화면 짧은 링크 복사"
          title="짧은 공유 링크 복사"
        >
          <Link2 size={14} />
          <span className="hidden lg:inline">공유 링크</span>
        </button>
      </div>
      )}

      <HighlightsFilterBar
        players={detail.players}
        teams={detail.teams}
        quarters={quarterOptions}
        filter={filter}
        onChange={next => {
          // 리그 피드에서만 — 어느 필터가 쓰이는지 측정(2026-12-05). 값(선수·팀)은 싣지 않는다
          if (feed) {
            const what = next.category !== filter.category ? `type:${next.category ?? 'none'}`
              : next.playerId !== filter.playerId ? 'player' : next.teamId !== filter.teamId ? 'team' : 'quarter'
            try { track('highlight_filter', { what }) } catch { /* ignore */ }
          }
          setFilter(next)
        }}
        totalClips={detail.clips.length}
        filteredCount={filteredClips.length}
        counts={counts}
        teamSectionLabel={teamSectionLabel}
        hideCategories={hideCategories}
        clutchTitle={clutchTitle}
      />

      {multiDay && <DateOrderToggle order={order} onChange={changeOrder} />}

      {feed ? (
        <div className="grid gap-3 lg:grid-cols-12 lg:items-start">
          <div ref={playerColRef} className={FEED_PLAYER_COL} style={{ background: 'var(--mm-ground)', zIndex: immersiveOpen ? 1000 : undefined }}>
            <HighlightsPlayer
              ref={playerHandleRef}
              clips={filteredClips}
              currentIdx={currentIdx}
              onIndexChange={onSelectIdx}
              onImmersiveChange={setImmersiveOpen}
              autoStart={init.autoStart}
              shortform={shortform}
            />
            <div className="grid grid-cols-2 gap-2 [&>*:first-child]:col-span-2 [&>*:nth-child(even):last-child]:col-span-2 sm:flex sm:flex-wrap sm:[&>*:first-child]:flex-1">
              <ImmersivePlayButton playerRef={playerHandleRef} disabled={!filteredClips[currentIdx]?.video_id} />
              <ClipShareButton clip={filteredClips[currentIdx]} source="highlights_round" />
              <CollectionShareButton
                title={collectionTitle([filter.playerId ? detail.players.find(p => p.id === filter.playerId)?.name : null, shareDateLabel(detail.date)], filteredClips.length)}
                count={filteredClips.length}
                source="highlights_round"
              />
              <ShortformMarkButton clip={filteredClips[currentIdx]} marks={shortform} />
            </div>
          </div>
          <div className={FEED_LIST_COL}>
            <HighlightsPlaylist
              clips={filteredClips}
              currentIdx={currentIdx}
              onSelect={onListSelect}
              scrollClassName={FEED_LIST_SCROLL}
              hideShare
            />
          </div>
        </div>
      ) : (
      <div className="grid gap-3 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-2">
          <HighlightsPlayer
            clips={filteredClips}
            currentIdx={currentIdx}
            onIndexChange={onSelectIdx}
            shortform={shortform}
          />
          {/* 파란날개 편집 모드 「숏폼에 담기」(2026-12-19 사용자) — 편집 모드가 아니면 안 그린다 */}
          {/* 잠긴 상태면 누르면 PIN 창(ShortformMarkButton 안에서) */}
          <div className="flex justify-end empty:hidden">
            <ShortformMarkButton clip={filteredClips[currentIdx]} marks={shortform} />
          </div>
        </div>
        {/* 레이아웃(LeagueLayoutClient)이 이미 pb-[56px+safe-area] 처리 · 플레이리스트 자체 스크롤로 재생기 자연스럽게 상단 유지 */}
        <div className="lg:col-span-4">
          <HighlightsPlaylist
            clips={filteredClips}
            currentIdx={currentIdx}
            onSelect={onSelectIdx}
          />
        </div>
      </div>
      )}
    </div>
  )
}
