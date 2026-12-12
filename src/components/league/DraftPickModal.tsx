'use client'
import { DRAFT_TEAM_FONT } from '@/lib/league/teamShortName'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Sprite, pingpong } from './draftShowArt'
import type { DraftPlayerBrief } from './DraftPickReveal'

import { X, Clock, AlertTriangle, Crown, ChevronDown, ChevronUp, ChevronsUpDown } from 'lucide-react'
import ConfirmModal from '@/components/league/ConfirmModal'
import { MAX_EXTENSIONS, EXTENSION_SECONDS } from '@/lib/draftTimer'
import { textOnBg } from '@/lib/util/contrastColor'
import { POSITION_GROUP_ORDER, POSITION_META, primaryPosition, type PositionGroup } from '@/lib/draft/positions'
import { positionShortOf, positionLabelOf } from '@/lib/league/positionGroup'
import { meetsAttemptMin } from '@/lib/stats/eligibility'

export interface PickModalPlayer {
  id: string
  name: string
  number: number | null
  position: string | null
  photo_url?: string | null
}

export interface PickModalMyPick {
  pick_number: number
  player_name: string
  player_position: string | null
  player_photo_url?: string | null
}

// 포지션 색·아이콘·분류는 @/lib/draft/positions 단일 진실. 여기서 다시 정의하지 않는다.

export default function DraftPickModal({
  open,
  onClose,
  players,
  selectedId,
  onSelect,
  onConfirm,
  confirming,
  pickNumber,
  remainingSeconds,
  inGrace,
  graceSeconds,
  clockPending = false,
  extensionsUsed,
  onExtend,
  extending,
  team,
  captainName,
  captainPhoto = null,
  myPicks,
  totalRounds,
  viewOnly = false,
  roundNumber,
  pickInRound,
  leagueId,
  briefs,
  participantIds,
}: {
  /** 드래프트 참가 인원(지명 대상 + 팀장) — 팝업 순위의 모집단(2026-12-04 운영진) */
  participantIds?: string[]
  /** 지명 확인 창의 강점·별명(2026-12-04 운영진) — drafts/[id]/briefs */
  briefs?: Record<string, DraftPlayerBrief> | null
  /** PC 시즌 기록 표시용(2026-12-04 운영진) */
  leagueId?: string
  open: boolean
  onClose: () => void
  players: PickModalPlayer[]
  selectedId: string | null
  /** null = 선택 해제(행 안의 「취소」). 부모 selectPlayer 가 이미 null 을 받는다. */
  onSelect: (id: string | null) => void
  onConfirm: () => void
  confirming: boolean
  pickNumber: number
  remainingSeconds: number | null
  inGrace: boolean
  graceSeconds: number
  /** 진행 중이지만 픽 마감이 아직 없음(공개 연출 대기) — 0초가 아니라 「곧 시작」으로 보여야 한다 */
  clockPending?: boolean
  extensionsUsed: number
  onExtend: () => void
  extending: boolean
  team: { id: string; name: string; color: string; banner_color?: string } | null
  captainName: string | null
  /** 팀장 사진 — 내 팀 사진 줄 맨 앞 */
  captainPhoto?: string | null
  myPicks: PickModalMyPick[]
  totalRounds: number
  /** 남은 선수 보기 전용(내 차례가 아닌 팀장) — 고르기·시계·연장 없음 */
  viewOnly?: boolean
  /** 총무 말풍선 안내용 — 지금 몇 라운드 몇 번째 픽 */
  roundNumber?: number
  pickInRound?: number
}) {
  const seasonStats = useSeasonStats(open ? leagueId : undefined)
  // PC 표 정렬(2026-12-04 운영진) — 머리글을 누르면 높은 순 → 낮은 순 → 원래 순
  const [sort, setSort] = useState<{ key: StatKey; dir: 'desc' | 'asc' } | null>(null)
  const toggleSort = (key: StatKey) => setSort(cur => (!cur || cur.key !== key ? { key, dir: 'desc' } : cur.dir === 'desc' ? { key, dir: 'asc' } : null))
  const sortList = (list: PickModalPlayer[]) => {
    if (!sort || !seasonStats) return list
    const v = (p: PickModalPlayer) => statValue(seasonStats.get(p.id) ?? null, sort.key)
    return [...list].sort((x, y) => {
      const a = v(x), b = v(y)
      if (a == null && b == null) return 0
      if (a == null) return 1
      if (b == null) return -1
      return sort.dir === 'desc' ? b - a : a - b
    })
  }
  const query = ''  // 검색창은 뺐다(2026-12-03 운영진)
  // 지명 확인 대화상자 대상. 행 안의 「픽 확정」은 이 창을 열 뿐이고,
  // 실제 전송은 창에서 한 번 더 누를 때만 일어난다(리허설: 목록에서 손가락이 미끄러져 오지명).
  const [confirmId, setConfirmId] = useState<string | null>(null)
  // 폰·태블릿 — 선수를 누르면 그 아래 시즌 기록 카드(PC 는 줄에 8칸이 이미 보인다, 2026-12-04 운영진)
  const [peekId, setPeekId] = useState<string | null>(null)
  const ranks = useMemo(() => participantRanks(seasonStats, participantIds ?? []), [seasonStats, participantIds])

  // Escape 로 닫기 — 확정 전송 중에는 무시(중복 제출/혼란 방지).
  // 확인 창이 떠 있으면 Esc 는 그 창만 닫아야 한다 → 여기서는 건너뛴다.
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !confirming && confirmId == null) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, confirming, confirmId, onClose])

  // 검색어 초기화는 부모가 픽마다 key 를 갈아 remount 하는 것으로 처리한다.
  // (effect 안에서 setQuery 를 부르면 cascading render 가 된다)
  const groups = useMemo(() => {
    const q = query.trim()
    const filtered = q
      ? players.filter(p => p.name.includes(q) || (p.number != null && String(p.number).includes(q)))
      : players
    const buckets = new Map<PositionGroup, PickModalPlayer[]>()
    for (const p of filtered) {
      const key = primaryPosition(p.position)
      const arr = buckets.get(key)
      if (arr) arr.push(p)
      else buckets.set(key, [p])
    }
    // 비어 있는 그룹(대개 「기타」)은 열 자체를 만들지 않는다 — 빈 칸이 가로폭만 먹는다.
    const ordered: { key: PositionGroup; list: PickModalPlayer[] }[] = []
    for (const key of POSITION_GROUP_ORDER) {
      const list = buckets.get(key)
      if (list?.length) ordered.push({ key, list })
    }
    return ordered
  }, [players, query])

  const confirmPlayer = players.find(p => p.id === confirmId) ?? null
  const closeConfirm = useCallback(() => setConfirmId(null), [])
  const acceptConfirm = useCallback(() => { setConfirmId(null); onConfirm() }, [onConfirm])

  if (!open) return null

  // 팀 컬러 위 잉크는 휘도 임계값이 아니라 실측 대비비로 고른다 —
  // 챗지피지기(#ff0000)는 임계값 방식이 흰 글자(4.00:1, AA 미달)를 골랐다.
  // 팀 색은 쓰지 않는다(2026-12-04 운영진 — 팀·포지션 색이 섞여 너무 알록달록). 고른 줄만 노랑으로 또렷하게
  const ink = { border: 'var(--mm-yellow-strong)' }
  const color = 'var(--mm-yellow)'
  const onColor = 'var(--mm-black)'
  const extLeft = Math.max(0, MAX_EXTENSIONS - extensionsUsed)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${pickNumber}순위 선수 선택`}
      // z-96: 픽 공개 연출(z-100) 아래, 라운드 슬레이트(z-95) 위.
      // 표면은 불투명 단색 — 전체화면이라 뒤를 비칠 이유가 없다.
      className="fixed inset-0 z-[96] flex flex-col bg-[var(--mm-panel)]"
      style={{
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
      }}
    >
      {/* (a) 전광판 — 팀·라운드·픽·남은 시간·연장을 한 덩어리로(2026-12-06 운영진 「요소가 너무 흩어져 있다」).
          PC 에서 화면 양 끝으로 갈라지던 정보를 가운데 한 판에 모은다. 닫기만 오른쪽 끝. */}
      <div className="shrink-0 flex items-start gap-2 px-1 pb-2 border-b border-[var(--mm-rule)]">
        <div className="flex-1 min-w-0 flex justify-center">
          <div className="w-full max-w-3xl rounded-xl border-2 border-[#3b3f4a] bg-[#0b0f17] text-[#ffffff] px-2 sm:px-4 py-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4"
            style={{ boxShadow: 'inset 0 0 0 1px #000, 0 2px 0 #00000033' }}>
            {/* 왼쪽 — 팀 */}
            <div className="min-w-0">
              <p className="hidden sm:block text-xs font-black tracking-[0.2em] text-[#fbbf24] whitespace-nowrap">{viewOnly ? 'POOL' : 'ON THE CLOCK'}</p>
              <p className="text-base sm:text-2xl whitespace-nowrap [overflow-wrap:normal] leading-tight" style={viewOnly ? undefined : { fontFamily: DRAFT_TEAM_FONT }}>{viewOnly ? '남은 선수' : (team?.name ?? '내 팀')}</p>
              {!viewOnly && <p className="text-xs sm:text-sm font-bold text-[#a3e635] whitespace-nowrap">내 차례</p>}
            </div>
            {/* 가운데 — 남은 시간(가장 크게) */}
            <div className="flex flex-col items-center min-w-[4.5rem] sm:min-w-[9rem]">
              {viewOnly ? (
                <span className="text-sm font-bold text-[#9ca3af] whitespace-nowrap">보기 전용</span>
              ) : clockPending ? (
                <span className="text-sm sm:text-base font-bold text-[#9ca3af] whitespace-nowrap">곧 시작</span>
              ) : inGrace ? (
                <span className="inline-flex items-center gap-1 font-mono text-[#f87171]" aria-label={`시간 초과, ${Math.max(0, graceSeconds)}초 뒤 자동 픽`}>
                  <AlertTriangle size={20} aria-hidden />
                  <span className="text-4xl sm:text-5xl font-black tabular-nums leading-none">{Math.max(0, graceSeconds)}</span>
                </span>
              ) : remainingSeconds != null ? (
                <span className={`font-mono text-4xl sm:text-6xl font-black tabular-nums leading-none ${remainingSeconds <= 10 ? 'text-[#f87171]' : 'text-[#fbbf24]'}`}
                  style={{ textShadow: remainingSeconds <= 10 ? '0 0 12px #ef444488' : '0 0 12px #f59e0b66' }}
                  aria-label={`${remainingSeconds}초 남음`}>
                  {remainingSeconds}
                </span>
              ) : <span className="text-sm text-[#9ca3af]">—</span>}
              {!viewOnly && <span className="text-[12px] font-bold text-[#9ca3af] whitespace-nowrap mt-0.5">{inGrace ? '곧 자동 픽' : '남은 초'}</span>}
            </div>
            {/* 오른쪽 — 라운드·픽 · 연장 */}
            <div className="min-w-0 flex flex-col items-end gap-1">
              <p className="text-right leading-tight">
                <span className="block text-[12px] sm:text-xs font-black tracking-[0.2em] text-[#fbbf24]">PICK</span>
                <span className="font-mono text-2xl sm:text-3xl font-black tabular-nums">#{pickNumber}</span>
              </p>
              {roundNumber != null && pickInRound != null && (
                <p className="text-xs sm:text-sm font-bold text-[#d1d5db] whitespace-nowrap"><span className="sm:hidden">{roundNumber}R · {pickInRound}번째</span><span className="hidden sm:inline">{roundNumber}라운드 {pickInRound}번째</span></p>
              )}
              {!viewOnly && <button
                type="button"
                onClick={onExtend}
                // 시계 시작 전 연장은 서버가 409 로 막는다 — 누를 수 있게 두면 실패 토스트만 뜬다
                // 시간 초과 뒤 유예 10초에도 쓸 수 있다(2026-12-06 운영진) — 지금부터 15초가 붙는다
                disabled={extLeft === 0 || extending || clockPending}
                className="mm-press min-h-11 px-2.5 inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-[var(--mm-radius-ctl)] bg-[#1f2937] text-[#ffffff] border border-[#4b5563] text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)]"
                aria-label={`픽 시간 ${EXTENSION_SECONDS}초 연장, ${extLeft}회 남음`}
              >
                <Clock size={14} aria-hidden />+{EXTENSION_SECONDS}초<span className="tabular-nums whitespace-nowrap font-normal">· {extLeft}회</span>
              </button>}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={confirming}
          aria-label="선수 선택 창 닫기"
          className="shrink-0 min-w-11 min-h-11 inline-flex items-center justify-center rounded-[var(--mm-radius-ctl)] text-[var(--mm-muted)] hover:text-[var(--mm-ink)] hover:bg-[var(--mm-panel-alt)] cursor-pointer transition-colors duration-200 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)]"
        >
          <X size={20} />
        </button>
      </div>

      {/* (b) 내 팀 지금까지 — 사진으로(2026-12-06 운영진 「글자만이라 안 보인다」). 팀장 → 뽑은 순서 → 남은 빈 자리.
          폰·태블릿은 전광판 아래 한 줄, PC 는 아래쪽 빈 자리(왼쪽 아래)에 크게. */}
      <div className="shrink-0 lg:hidden px-1 py-2 border-b border-[var(--mm-rule)] flex items-end gap-2">
        <div className="flex-1 min-w-0">
          <MyTeamStrip teamColor={team?.banner_color ?? null} captainName={captainName} captainPhoto={captainPhoto} myPicks={myPicks} totalRounds={totalRounds} size="sm" />
        </div>
        {/* 폰·태블릿 = 총무를 목록 위에 겹치지 않고 내 팀 줄 오른쪽에 작게(2026-12-12 운영진 「선수 이름을 가린다」) */}
        {roundNumber != null && pickInRound != null && (() => {
          const hint = !viewOnly && !clockPending && (inGrace || (remainingSeconds != null && remainingSeconds <= 10)) && extLeft > 0
          return (
            <div aria-live="polite" className="shrink-0 flex items-end gap-1">
              <div key={hint ? 'hint' : 'pick'} className={`mb-6 rounded-lg px-2 py-1 text-xs font-black whitespace-nowrap ${hint ? 'bg-[var(--mm-yellow)] text-[var(--mm-black)]' : 'bg-[var(--mm-black)] text-[#ffffff]'}`}>
                {hint ? `+${EXTENSION_SECONDS}초 · ${extLeft}회` : `${roundNumber}R ${pickInRound}번째`}
              </div>
              <div className="w-20 h-20"><HostTalk /></div>
            </div>
          )
        })()}
      </div>
      <div className="hidden lg:block pointer-events-none absolute left-3 bottom-3 z-[1] max-w-[calc(100%-22rem)] rounded-xl bg-[var(--mm-panel)]/95 border border-[var(--mm-rule)] px-3 py-2" style={{ marginBottom: 'env(safe-area-inset-bottom)', boxShadow: 'var(--mm-shadow-md)' }}>
        <MyTeamStrip teamColor={team?.banner_color ?? null} captainName={captainName} captainPhoto={captainPhoto} myPicks={myPicks} totalRounds={totalRounds} size="lg" />
      </div>

      {/* (c) 포지션 그룹별 선수 목록 — 1280 에서는 전체가 한 화면. 390 에서는 이 영역만 스크롤한다
          (헤더·내 팀은 고정이라 남은 시간은 절대 사라지지 않는다).
          모바일은 **세로 스택**이다: 390px 을 3열로 쪼개면 한 칸이 약 120px 이라
          「홍길동 픽 확정」 인라인 버튼이 두 줄로 접히고 이름도 잘린다(실측). 그룹이 3개뿐이라
          스택해도 스크롤이 길지 않다. sm 이상부터 그룹 수만큼 열을 세운다. */}
      <div className="flex-1 min-h-0 overflow-y-auto px-1 pb-8 lg:pb-80">
        {/* 길게 누르기는 폰의 글자 고르기와 겹쳐 뺐다(2026-12-04 운영진) — 기록은 「남은 선수 보기」에서 눌러 본다 */}
        <p className="lg:hidden pt-2 pb-1 text-sm font-bold text-[var(--mm-muted)] break-keep">{viewOnly ? '선수를 누르면 시즌 기록·순위.' : '시즌 기록은 「남은 선수 보기」에서.'}</p>
        {groups.length === 0 ? (
          <p className="text-center text-base text-[var(--mm-muted)] py-10">해당하는 선수가 없습니다</p>
        ) : (
          <div
            className="grid [grid-template-columns:repeat(var(--dpm-cols),minmax(0,1fr))] gap-x-1.5 gap-y-3 sm:gap-x-2 sm:[grid-template-columns:repeat(var(--dpm-cols),minmax(0,1fr))]"
            style={{ '--dpm-cols': groups.length, '--dpm-row': 'minmax(6.5rem,1.6fr) repeat(8,minmax(0,1fr))' } as React.CSSProperties}
          >
            {groups.map(g => {
              const meta = POSITION_META[g.key]
              const PosIcon = meta.Icon
              return (
              // scroll-mt: 모바일에서 그룹으로 튈 때 머리띠가 상단 고정 영역에 가리지 않게.
              // 위쪽 얇은 구분선은 모바일(세로 스택)에서만 — sm 이상은 열이 나란히라 선이 노이즈다.
              <div key={g.key} id={`dpm-group-${g.key}`} className="min-w-0 scroll-mt-2">
                {/* 포지션 머리띠 — 색 + 아이콘 + 코드 + 인원. 색만으로 구분하지 않도록
                    코드 글자와 아이콘을 항상 함께 둔다(색각 이상·흑백 프린트 대비). */}
                <div
                  className="mb-1.5 px-2 min-h-9 flex items-center gap-1.5 rounded-md"
                  style={{ backgroundColor: meta.color, color: meta.ink }}
                >
                  <PosIcon size={16} aria-hidden className="hidden sm:block shrink-0" />
                  <span className="text-sm font-black whitespace-nowrap">{meta.label}</span>
                  <span className="ml-auto text-sm font-bold tabular-nums" aria-label={`${meta.label} ${g.list.length}명`}>
                    {g.list.length}
                  </span>
                </div>
                {seasonStats && (
                  <div className="hidden lg:grid [grid-template-columns:var(--dpm-row)] gap-x-0.5 px-2 pb-1 text-center" style={{ borderLeft: '4px solid transparent' }}>
                    <span />
                    {STAT_COLS.map(c => (
                      <button key={c.key} type="button" onClick={() => toggleSort(c.key)}
                        className={`min-h-8 mx-px inline-flex items-center justify-center gap-0.5 text-xs font-bold whitespace-nowrap cursor-pointer rounded-md border ${sort?.key === c.key ? 'bg-[var(--mm-yellow)] border-[var(--mm-yellow-strong)] text-[var(--mm-black)]' : 'bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)] hover:bg-[var(--mm-yellow)]'}`}
                        aria-label={`${c.label}로 정렬`} aria-pressed={sort?.key === c.key}>
                        {c.label}
                        {sort?.key === c.key
                          ? (sort.dir === 'desc' ? <ChevronDown size={14} aria-hidden /> : <ChevronUp size={14} aria-hidden />)
                          : <ChevronsUpDown size={12} aria-hidden className="opacity-50" />}
                      </button>
                    ))}
                  </div>
                )}
                <div className="space-y-1">
                  {sortList(g.list).map(p => {
                    const isSel = !viewOnly && p.id === selectedId
                    return (
                      <div key={p.id}>
                        <button
                          type="button"
                          onClick={() => {
                            // 남은 선수 보기 = 누르면 기록 · 내 차례 = 누르면 고르기
                            if (viewOnly) setPeekId(id => (id === p.id ? null : p.id))
                            else onSelect(isSel ? null : p.id)
                          }}
                          aria-pressed={isSel}
                          className={`w-full min-h-11 lg:min-h-14 px-1.5 sm:px-2 rounded-[var(--mm-radius-ctl)] border flex items-center gap-1.5 lg:grid lg:[grid-template-columns:var(--dpm-row)] lg:gap-x-0.5 text-sm font-bold text-left cursor-pointer select-none [-webkit-touch-callout:none] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)] ${
                            isSel ? 'border-transparent' : 'bg-[var(--mm-panel)] border-[var(--mm-rule)] text-[var(--mm-ink)] hover:border-[var(--mm-yellow)]'
                          }`}
                          // 좌측 4px 은 포지션 색 — 행 하나만 봐도 어느 열의 선수인지 알 수 있다.
                          style={{
                            borderLeft: `4px solid ${meta.color}`,
                            ...(isSel ? { backgroundColor: color, color: onColor, boxShadow: `inset 0 0 0 2px ${ink.border}`, borderLeftColor: ink.border } : null),
                          }}
                        >
                          {/* 사진·이름 한 칸 + PC(lg↑)는 시즌 기록 8칸(머리글은 포지션 표 위 한 줄, 2026-12-04 운영진) */}
                          <span className="flex items-center gap-1.5 min-w-0">
                            <PlayerPhoto url={p.photo_url} name={p.name} className="hidden sm:block w-10 h-10 lg:w-12 lg:h-12 shrink-0" />
                            <span className="whitespace-nowrap text-sm lg:text-base">{p.name}</span>
                          </span>
                          <StatCells s={seasonStats?.get(p.id) ?? null} />
                        </button>
                        {peekId === p.id && <StatCard name={p.name} s={seasonStats?.get(p.id) ?? null} loading={!seasonStats} rank={ranks?.byId.get(p.id) ?? null} total={ranks?.total ?? 0} onClose={() => setPeekId(null)} />}

                        {/* 인라인 확정 — 고른 그 자리에서 끝낸다. 하단 고정 확정 바는 없앴다
                            (같은 일을 하는 버튼이 둘이라 어느 쪽이 "진짜"인지 매번 물었다).
                            이 버튼은 전송하지 않고 확인 창을 연다 — 지명은 되돌릴 수 없다.
                            펼침은 grid-template-rows 0fr→1fr + opacity/translate 로만 —
                            width/height 애니메이션은 매 프레임 레이아웃을 다시 계산한다. */}
                        <div
                          className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${
                            isSel ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                          }`}
                        >
                          <div className="overflow-hidden">
                            <div
                              className={`pt-1 pb-1.5 space-y-1 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none ${
                                isSel ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setConfirmId(p.id)}
                                disabled={confirming}
                                tabIndex={isSel ? 0 : -1}
                                aria-hidden={!isSel}
                                className="w-full min-h-11 rounded-[var(--mm-radius-ctl)] text-sm sm:text-base font-black whitespace-nowrap cursor-pointer disabled:cursor-not-allowed disabled:bg-[var(--mm-panel-alt)] disabled:text-[var(--mm-muted)] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)]"
                                style={confirming ? undefined : { backgroundColor: color, color: onColor, boxShadow: `inset 0 0 0 1px ${ink.border}` }}
                              >
                                {confirming ? '등록 중' : <><span className="hidden sm:inline">{p.name} </span>픽 확정</>}
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelect(null)}
                                disabled={confirming}
                                tabIndex={isSel ? 0 : -1}
                                aria-hidden={!isSel}
                                className="w-full min-h-11 rounded-[var(--mm-radius-ctl)] text-sm font-bold text-[var(--mm-muted)] hover:text-[var(--mm-ink)] hover:bg-[var(--mm-panel-alt)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)]"
                              >
                                취소
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 총무 안내 — 오른쪽 아래 빈 자리에 김민수 총무 + 말풍선(2026-12-04 운영진). 누름은 통과
          10초 남으면 「+15초」 연장을 소개한다(남은 횟수가 있을 때) */}
      {roundNumber != null && pickInRound != null && (() => {
        const hint = !viewOnly && !clockPending && (inGrace || (remainingSeconds != null && remainingSeconds <= 10)) && extLeft > 0
        return (
          <div aria-live="polite" className="hidden lg:flex pointer-events-none absolute right-2 bottom-2 flex-col items-end" style={{ marginBottom: 'env(safe-area-inset-bottom)' }}>
            <div key={hint ? 'hint' : 'pick'} className={`relative mr-10 rounded-xl px-3 py-1.5 text-sm font-black whitespace-nowrap ${hint ? 'bg-[var(--mm-yellow)] text-[var(--mm-black)]' : 'bg-[var(--mm-black)] text-[#ffffff]'}`}>
              {hint ? <>
                <p>시간이 모자라면 「+{EXTENSION_SECONDS}초」!</p>
                <p className="text-xs font-bold">남은 연장 {extLeft}회</p>
              </> : <p>{roundNumber}라운드 {pickInRound}번째 픽{viewOnly ? '' : '!'}</p>}
              <span aria-hidden className={`absolute right-6 -bottom-1.5 w-3 h-3 rotate-45 ${hint ? 'bg-[var(--mm-yellow)]' : 'bg-[var(--mm-black)]'}`} />
            </div>
            <div className="w-48 h-48 -mt-4"><HostTalk /></div>
          </div>
        )
      })()}

      {/* 지명 확인 — 되돌릴 수 없는 액션이므로 팀·포지션을 다시 읽히고 한 번 더 받는다.
          Esc·배경 탭은 취소(ConfirmModal 이 이미 둘 다 처리한다). */}
      <ConfirmModal
        open={confirmPlayer != null}
        title="이 선수를 지명할까요?"
        confirmLabel="지명 확정"
        cancelLabel="취소"
        onConfirm={acceptConfirm}
        onCancel={closeConfirm}
      >
        {confirmPlayer && (() => {
          const pm = POSITION_META[primaryPosition(confirmPlayer.position)]
          return (
            <div className="space-y-3">
              <div className="flex items-center gap-4">
                <PlayerPhoto url={confirmPlayer.photo_url} name={confirmPlayer.name} className="w-24 h-24 sm:w-28 sm:h-28 shrink-0" />
                <div className="min-w-0 space-y-2">
                  <p className="text-xl font-black text-[var(--mm-ink)] whitespace-nowrap">{confirmPlayer.name}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="px-2.5 min-h-8 inline-flex items-center rounded-[var(--mm-radius-chip)] text-sm font-black whitespace-nowrap"
                      style={{ backgroundColor: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', boxShadow: 'inset 0 0 0 1px var(--mm-rule)' }}>{team?.name ?? '내 팀'}</span>
                    <span className="px-2.5 min-h-8 inline-flex items-center rounded-[var(--mm-radius-chip)] text-sm font-black whitespace-nowrap"
                      style={{ backgroundColor: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', boxShadow: 'inset 0 0 0 1px var(--mm-rule)' }}>{positionLabelOf(confirmPlayer.position) || '포지션 미등록'}</span>
                  </div>
                </div>
              </div>
              {(() => {
                const b = briefs?.[confirmPlayer.id]
                const tags = strengthTags(b)
                const nick = b?.nickname?.trim()
                if (!tags.length && !nick) return null
                return (
                  <div className="space-y-1.5">
                    {nick && <p className="text-sm font-black text-[var(--mm-ink)] break-keep">「{nick}」</p>}
                    {tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {tags.map(t => (
                          <span key={t} className="px-2 min-h-7 inline-flex items-center rounded-[var(--mm-radius-chip)] bg-[var(--mm-yellow-soft)] text-[var(--mm-ink)] text-xs font-black whitespace-nowrap">{t}</span>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })()}
              <p className="flex items-center gap-2 rounded-[var(--mm-radius-ctl)] bg-[var(--mm-negative-bg)] px-3 py-2 text-sm font-bold text-[var(--mm-negative)] break-keep">
                <AlertTriangle size={16} className="shrink-0" aria-hidden /> 확정 후 되돌릴 수 없어요
              </p>
            </div>
          )
        })()}
      </ConfirmModal>
    </div>
  )
}

/** 내 팀 사진 줄 — 팀장(왕관) → 뽑은 순서대로 → 남은 빈 자리 */
function MyTeamStrip({ teamColor, captainName, captainPhoto, myPicks, totalRounds, size }: {
  teamColor: string | null; captainName: string | null; captainPhoto: string | null; myPicks: PickModalMyPick[]; totalRounds: number; size: 'sm' | 'lg'
}) {
  const ph = size === 'lg' ? 'w-16 h-16' : 'w-11 h-11'
  const cell = size === 'lg' ? 'w-[4.75rem]' : 'w-14'
  const empty = Math.max(0, totalRounds - myPicks.length)
  // 이름표 = 그 팀 유니폼 색 바탕 + 대비 글자(2026-12-12 운영진) · 밝은 바탕(흰·노랑)은 가는 남색 테
  const tagBg = teamColor || 'var(--mm-panel-alt)'
  const tagFg = teamColor ? textOnBg(teamColor) : 'var(--mm-ink)'
  const tag = { background: tagBg, color: tagFg, boxShadow: teamColor && tagFg !== '#ffffff' ? 'inset 0 0 0 1px #1d2738' : undefined }
  return (
    <div>
      <p className="text-xs sm:text-sm font-black text-[var(--mm-ink)] mb-1.5">
        내 팀 <span className="text-[var(--mm-muted)] tabular-nums font-bold">· 뽑은 선수 {myPicks.length}/{totalRounds}</span>
      </p>
      <div className="flex flex-wrap gap-x-1.5 gap-y-2">
        {captainName && (
          <div className={`${cell} flex flex-col items-center`}>
            <div className="relative">
              <PlayerPhoto url={captainPhoto} name={captainName} className={`${ph} ring-2 ring-[var(--mm-yellow-strong)]`} />
              <Crown size={16} aria-hidden className="absolute -top-2 left-1/2 -translate-x-1/2 text-[var(--mm-yellow-strong)] fill-[var(--mm-yellow)]" />
            </div>
            <span className="mt-1 px-1.5 rounded text-[12px] font-black whitespace-nowrap" style={tag}>{captainName}</span>
            <span className="text-[12px] text-[var(--mm-muted)] whitespace-nowrap">팀장</span>
          </div>
        )}
        {myPicks.map((p, i) => (
          <div key={p.pick_number} className={`${cell} flex flex-col items-center`}>
            <PlayerPhoto url={p.player_photo_url} name={p.player_name} className={ph} />
            <span className="mt-1 px-1.5 rounded text-[12px] font-black whitespace-nowrap" style={tag}>{p.player_name}</span>
            <span className="text-[12px] text-[var(--mm-muted)] whitespace-nowrap tabular-nums">{i + 1}픽{positionShortOf(p.player_position) ? ` · ${positionShortOf(p.player_position)}` : ''}</span>
          </div>
        ))}
        {Array.from({ length: empty }).map((_, i) => (
          <div key={`e${i}`} aria-hidden className={`${cell} ${size === 'sm' ? 'hidden' : 'flex'} flex-col items-center`}>
            <span className={`${ph} rounded-full border-2 border-dashed border-[var(--mm-rule)]`} />
            <span className="mt-1 text-[12px] text-[var(--mm-muted)] whitespace-nowrap tabular-nums">{myPicks.length + i + 1}픽</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** 선수 사진 — 없으면 이름 첫 글자 */
function PlayerPhoto({ url, name, className = '' }: { url?: string | null; name: string; className?: string }) {
  return url
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={url} alt="" loading="lazy" className={`${className} rounded-full object-cover bg-[var(--mm-panel-alt)]`} />
    : <span aria-hidden className={`${className} rounded-full bg-[var(--mm-panel-alt)] text-[var(--mm-muted)] font-black flex items-center justify-center`}>{name.slice(0, 1)}</span>
}
/** 말하는 총무(그림 띠 왕복) */
function HostTalk() {
  const [t, setT] = useState(0)
  useEffect(() => {
    // 동작 줄이기 기기는 그림을 멈춘다(2026-12-04 5단계)
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const id = window.setInterval(() => setT(x => x + 1), 110); return () => window.clearInterval(id)
  }, [])
  return <Sprite src="host-talk" pick={n => pingpong(t, 0, n - 1)} />
}

type SeasonLine = { gp: number; pts: number; reb: number; ast: number; stl: number; blk: number; tov: number; fgm: number; fga: number; fg3m: number; fg3a: number }
/** 올해 시즌 기록(하루 평균) — PC 픽 창에서만 쓴다. 정본 stats 라우트 그대로(같은 캐시 항목). */
function useSeasonStats(leagueId?: string) {
  const [map, setMap] = useState<Map<string, SeasonLine> | null>(null)
  useEffect(() => {
    if (!leagueId || typeof window === 'undefined') return
    const y = new Date().getFullYear()
    let alive = true
    fetch(`/api/leagues/${leagueId}/stats?from=${y}-01-01&to=${y}-12-31`)
      .then(r => (r.ok ? r.json() : null))
      .then((d: { players?: (SeasonLine & { player_id: string })[]; guests?: (SeasonLine & { player_id: string })[] } | null) => {
        if (!alive || !d) return
        setMap(new Map([...(d.players ?? []), ...(d.guests ?? [])].map(r => [r.player_id, r])))
      })
      .catch(() => {})
    return () => { alive = false }
  }, [leagueId])
  return map
}

type StatKey = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'fg' | 'fg3' | 'tov'
const STAT_COLS: { key: StatKey; label: string }[] = [
  { key: 'pts', label: '득점' }, { key: 'reb', label: '리바' }, { key: 'ast', label: '어시' }, { key: 'stl', label: '스틸' },
  { key: 'blk', label: '블록' }, { key: 'fg', label: '야투' }, { key: 'fg3', label: '3점' }, { key: 'tov', label: '턴오버' },
]
function statValue(s: SeasonLine | null, k: StatKey): number | null {
  if (!s || !s.gp) return null
  if (k === 'fg') return s.fga > 0 ? s.fgm / s.fga : null
  if (k === 'fg3') return s.fg3a > 0 ? s.fg3m / s.fg3a : null
  return s[k] / s.gp
}
/** 시즌 기록 8칸 — PC(lg↑)만. 출전 기록이 없으면 「—」 */
function StatCells({ s }: { s: SeasonLine | null }) {
  return <>
    {STAT_COLS.map(c => {
      const v = statValue(s, c.key)
      const t = v == null ? '—' : c.key === 'fg' || c.key === 'fg3' ? `${Math.round(v * 100)}%` : v.toFixed(1)
      return <span key={c.key} className="hidden lg:block text-center text-sm font-black tabular-nums whitespace-nowrap">{t}</span>
    })}
  </>
}

/** 폰·태블릿 시즌 기록 — 가운데 팝업 창(칸 안에 펼치면 좁아 숫자가 겹쳤다, 2026-12-04 운영진) · 4칸 × 2줄 · 하루 평균 */
function StatCard({ name, s, loading, rank, total, onClose }: { name: string; s: SeasonLine | null; loading: boolean; rank: Partial<Record<StatKey, number>> | null; total: number; onClose: () => void }) {
  if (typeof document === 'undefined') return null
  return createPortal(
    <div className="lg:hidden fixed inset-0 z-[200] flex items-center justify-center bg-[#000000a0] p-4" onClick={onClose} role="dialog" aria-label={`${name} 시즌 기록`}>
    <div className="w-full max-w-sm rounded-2xl border-2 border-[var(--mm-rule)] bg-[var(--mm-panel)] p-4 select-none" onClick={e => e.stopPropagation()}>
      <div className="flex items-center justify-between mb-2">
        <p className="text-lg font-black text-[var(--mm-ink)] whitespace-nowrap">{name}</p>
        <button type="button" onClick={onClose} aria-label="닫기" className="min-h-11 min-w-11 rounded-[var(--mm-radius-ctl)] text-xl font-bold text-[var(--mm-muted)] cursor-pointer">✕</button>
      </div>
      <p className="text-sm font-bold text-[var(--mm-muted)] mb-2 whitespace-nowrap">
        {loading ? '시즌 기록 불러오는 중' : s?.gp ? `올해 시즌 · ${s.gp}일 출전 · 하루 평균` : '올해 출전 기록 없음'}
      </p>
      {!!s?.gp && total > 0 && <p className="text-xs font-bold text-[var(--mm-muted)] mb-2 whitespace-nowrap">순위 = 드래프트 참가 {total}명 중</p>}
      {!!s?.gp && (
        <div className="grid grid-cols-4 gap-1.5">
          {STAT_COLS.map(c => {
            const v = statValue(s, c.key)
            const t = v == null ? '—' : c.key === 'fg' || c.key === 'fg3' ? `${Math.round(v * 100)}%` : v.toFixed(1)
            return (
              <div key={c.key} className="rounded-[var(--mm-radius-ctl)] bg-[var(--mm-panel-alt)] py-2 text-center">
                <p className="text-xs font-bold text-[var(--mm-muted)] whitespace-nowrap">{c.label}</p>
                <p className="text-lg font-black tabular-nums text-[var(--mm-ink)] whitespace-nowrap">{t}</p>
                {(() => {
                  const r = rank?.[c.key]
                  if (r == null) return <p className="text-xs font-bold text-[var(--mm-muted)]">—</p>
                  return <p className={`text-xs font-black tabular-nums whitespace-nowrap ${r <= 3 ? 'text-[var(--mm-yellow-strong)]' : 'text-[var(--mm-muted)]'}`}>{r}위</p>
                })()}
              </div>
            )
          })}
        </div>
      )}
    </div>
    </div>,
    document.body,
  )
}

/** 강점 = 리그 순위가 높은 부문 셋(「득점 3위」) — 공개 화면(DraftPickReveal)과 같은 재료 */
function strengthTags(b: DraftPlayerBrief | null | undefined): string[] {
  if (!b?.gp || !b.rank) return []
  const names: [keyof NonNullable<DraftPlayerBrief['rank']>, string][] = [
    ['ppg', '득점'], ['rpg', '리바운드'], ['apg', '어시스트'], ['spg', '스틸'], ['bpg', '블록'], ['fg_pct', '야투율'], ['fg3_pct', '3점슛'],
  ]
  return names
    .map(([k, n]) => [n, b.rank![k]] as const)
    .filter((x): x is readonly [string, number] => x[1] != null)
    .sort((a, b2) => a[1] - b2[1])
    .slice(0, 3)
    .map(([n, r]) => `${n} ${r}위`)
}

/**
 * 드래프트 참가 인원(지명 대상 + 팀장) 중 순위 — 하루 평균 · 동점 1·2·2·4 · 턴오버는 적을수록 1위.
 * 야투율·3점은 시도 기준을 채운 사람만(리더보드와 같은 규칙). 올해 출전이 없으면 순위 없음.
 */
function participantRanks(stats: Map<string, SeasonLine> | null, ids: string[]) {
  if (!stats || !ids.length) return null
  const uniq = [...new Set(ids)]
  const byId = new Map<string, Partial<Record<StatKey, number>>>()
  for (const c of STAT_COLS) {
    const rows: { id: string; v: number }[] = []
    for (const id of uniq) {
      const s = stats.get(id)
      if (!s?.gp) continue
      if (c.key === 'fg' && !meetsAttemptMin({ ...s, fta: 0 }, 'fg_pct')) continue
      if (c.key === 'fg3' && !meetsAttemptMin({ ...s, fta: 0 }, 'fg3_pct')) continue
      const v = statValue(s, c.key)
      if (v != null) rows.push({ id, v })
    }
    const asc = c.key === 'tov'
    rows.sort((a, b) => (asc ? a.v - b.v : b.v - a.v))
    rows.forEach((r, i) => {
      const rk = i > 0 && r.v === rows[i - 1].v ? (byId.get(rows[i - 1].id)?.[c.key] ?? i + 1) : i + 1
      const cur = byId.get(r.id) ?? {}
      cur[c.key] = rk
      byId.set(r.id, cur)
    })
  }
  return { byId, total: uniq.length }
}
