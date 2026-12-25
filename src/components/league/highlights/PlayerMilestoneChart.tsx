'use client'
import { useOpenPlayerCard } from '@/contexts/PlayerCardContext'
// 커리어 마일스톤 · 나무(TREE) 뷰 (2026-07-19 재설계)
//   · 5개 지표 = 5개 나무 (득점/리바운드/어시스트/스틸/블록)
//   · 각 나무 = 세로 축 · 임계값 눈금 · 선수 아바타 핀
//   · 각 선수는 자기 누적치에 해당하는 y 위치에 핀 → "어디쯤 위치하는지" 한눈에
//   · 겹치는 핀은 옆으로 오프셋 (최대 4개 · 넘치면 "+N")
//   · 임계값 자동 확장: 리그 최다치가 상한 넘어서면 두 배씩 push
// 아바타 클릭 → 선수별 하이라이트로 이동

import { useMemo, useState, useEffect } from 'react'
import { X, ChevronRight, ChevronDown } from 'lucide-react'
import { MILESTONE_LADDER, MILESTONE_STEP } from '@/lib/stats/milestoneLadder'
import { positionLabelOf } from '@/lib/league/positionGroup'

// 선수카드 모달 · 상호작용 트리거 후에만 필요 (recharts 등 포함)

export type PlayerMilestoneData = {
  player_id: string
  name: string
  number: number | null
  position: string | null
  photo_url: string | null
  pts: number
  reb: number
  ast: number
  stl: number
  blk: number
}

// 각 지표: 기본 임계값 사다리 + 확장 스텝
//   · 리그 1위 값에 따라 TOP 을 근사치로 스냅 → 선수 분포가 촘촘히 몰리지 않음
//   · 색은 globals.css 의 다계열 팔레트(--mm-series-1..5) — 라벨 글자로도 쓰여 라이트/다크 모두 4.5:1↑.
//     var() 라 hex 뒤에 알파를 붙일 수 없다 → 반투명은 color-mix 로 만든다.
//   · 눈금·확장 스텝의 정본은 lib/stats/milestoneLadder.ts — 홈 마일스톤·/me 체이서와 같은 표(2026-10-15)
const METRICS = [
  { key: 'pts', label: '득점', color: 'var(--mm-series-1)', base: MILESTONE_LADDER.pts, step: MILESTONE_STEP.pts },
  { key: 'reb', label: '리바운드', color: 'var(--mm-series-2)', base: MILESTONE_LADDER.reb, step: MILESTONE_STEP.reb },
  { key: 'ast', label: '어시스트', color: 'var(--mm-series-3)', base: MILESTONE_LADDER.ast, step: MILESTONE_STEP.ast },
  { key: 'stl', label: '스틸', color: 'var(--mm-series-4)', base: MILESTONE_LADDER.stl, step: MILESTONE_STEP.stl },
  { key: 'blk', label: '블록', color: 'var(--mm-series-5)', base: MILESTONE_LADDER.blk, step: MILESTONE_STEP.blk },
] as const

type MetricKey = typeof METRICS[number]['key']

// TOP 을 1위 값에 근사치로 스냅
//   · 1위 ≤ 기본 사다리의 어떤 값 → 그 값을 TOP 으로 · 그 이하 눈금만 표시
//   · 1위 > 기본 사다리 최대 → step 단위로 올림한 값을 TOP 으로 추가
// 예: 사다리 끝이 5000 이고 1위=5400 → TOP=5500 (step 500)
function buildThresholds(base: readonly number[], step: number, leaderValue: number): number[] {
  for (const t of base) {
    if (t >= leaderValue) {
      // 1위 값이 base 안 · 그 이하 값들만
      return base.filter(v => v <= t)
    }
  }
  // 1위 값이 base 초과 · step 단위 올림
  const snapped = Math.max(step, Math.ceil(leaderValue / step) * step)
  return [...base, snapped]
}

interface Props {
  players: PlayerMilestoneData[]
  orgSlug: string
  leagueId: string
}

export default function PlayerMilestoneChart({ players }: Props) {
  // 활동 있는 선수만
  const activePlayers = useMemo(
    () => players.filter(p => p.pts + p.reb + p.ast + p.stl + p.blk > 0),
    [players],
  )

  // hover 가능 디바이스 여부 (PC vs 터치)
  //   · PC: 클릭 → 선수카드 모달 직행
  //   · 모바일: 클릭 → 프로필 확대 팝오버 (요약 + CTA)
  const [hoverCapable, setHoverCapable] = useState(true)  // 서버 렌더 시 PC 가정
  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)')
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 미디어쿼리는 클라이언트에서만 판정 가능, 마운트 1회 동기화
    setHoverCapable(mq.matches)
    const handler = (e: MediaQueryListEvent) => setHoverCapable(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  // 상태 · 모바일 팝오버 (하나만 노출) · 선수카드 모달 · 선수 지정(찾기)
  const [popoverPid, setPopoverPid] = useState<string | null>(null)
  // 선수 카드는 레이아웃의 전역 카드 하나로 연다(2026-10-14, contexts/PlayerCardContext)
  const openPlayerCard = useOpenPlayerCard()
  const setModalPid = (pid: string) => {
    const pl = activePlayers.find(p => p.player_id === pid)
    openPlayerCard?.({ playerId: pid, playerName: pl?.name })
  }
  const [pinnedPid, setPinnedPid] = useState<string | null>(null)  // 상시 강조할 선수 (내 이름 찾기)

  // 셀렉트 목록 · 이름순 정렬
  const sortedForSelect = useMemo(
    () => [...activePlayers].sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    [activePlayers],
  )
  const pinnedPlayer = pinnedPid ? activePlayers.find(p => p.player_id === pinnedPid) ?? null : null

  const popoverPlayer = popoverPid ? activePlayers.find(p => p.player_id === popoverPid) ?? null : null

  // 아바타 클릭 · 디바이스별 분기
  function handlePinClick(pid: string) {
    if (hoverCapable) {
      // PC 는 바로 선수카드 랜딩
      setModalPid(pid)
    } else {
      // 모바일: 팝오버 토글 (같은 아바타 재탭 = 닫기)
      setPopoverPid(prev => prev === pid ? null : pid)
    }
  }

  function openCardFromPopover() {
    if (popoverPid) {
      setModalPid(popoverPid)
      setPopoverPid(null)
    }
  }

  // 지표별 임계값 사다리 · TOP = 리그 1위 값 근사치로 스냅 (분포 시인성 개선)
  const thresholdsByMetric = useMemo(() => {
    const out: Record<MetricKey, number[]> = { pts: [], reb: [], ast: [], stl: [], blk: [] }
    for (const m of METRICS) {
      const leaderValue = Math.max(0, ...activePlayers.map(p => p[m.key]))
      out[m.key] = leaderValue > 0
        ? buildThresholds(m.base, m.step, leaderValue)
        : [m.base[0]]  // 활동 전무 시 최소 눈금 하나만
    }
    return out
  }, [activePlayers])

  const [hoverPid, setHoverPid] = useState<string | null>(null)

  return (
    <div className="space-y-16px">
      {/* 선수 찾기 · 지정한 선수는 5개 나무 모두 상시 강조 + 그 위치에 가이드 라인 */}
      <div
        className="flex flex-wrap items-center gap-8px sm:gap-16px pb-16px"
        style={{ borderBottom: '1px solid var(--mm-rule)' }}
      >
        <label
          className="text-xs font-bold"
          style={{ color: 'var(--mm-muted)' }}
          htmlFor="milestone-player-select"
        >
          내 선수 찾기
        </label>
        <div className="relative flex-1 min-w-[160px] max-w-[280px]">
          <select
            id="milestone-player-select"
            value={pinnedPid ?? ''}
            onChange={e => setPinnedPid(e.target.value || null)}
            className="w-full appearance-none cursor-pointer text-sm font-bold min-h-[36px] px-3 pr-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
            style={{
              background: pinnedPid ? 'var(--mm-yellow)' : 'var(--mm-panel-alt)',
              color: pinnedPid ? 'var(--mm-black)' : 'var(--mm-ink-soft)',
              border: `1px solid ${pinnedPid ? 'var(--mm-black)' : 'var(--mm-rule)'}`,
              borderRadius: 'var(--mm-radius-ctl)',
            }}
            aria-label="찾을 선수 고르기 · 5개 나무에서 그 선수 위치가 계속 강조돼요"
          >
            <option value="">선수 고르기</option>
            {sortedForSelect.map(p => (
              <option key={p.player_id} value={p.player_id}>
                {p.number != null ? `#${p.number} ` : ''}{p.name}
              </option>
            ))}
          </select>
          {/* select 우측 드롭 화살표 */}
          <ChevronDown
            size={14}
            aria-hidden
            className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: pinnedPid ? 'var(--mm-black)' : 'var(--mm-muted)' }}
          />
        </div>
        {pinnedPid && pinnedPlayer && (
          <button
            type="button"
            onClick={() => setPinnedPid(null)}
            className="mm-press inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1.5 min-h-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
            style={{
              background: 'var(--mm-panel-alt)',
              color: 'var(--mm-ink-soft)',
              border: '1px solid var(--mm-rule)',
              borderRadius: 'var(--mm-radius-ctl)',
            }}
            aria-label="선수 지정 해제"
          >
            <X size={14} />
            해제
          </button>
        )}
      </div>

      {/* 5개 나무 · 데스크탑 grid-5 · 태블릿 grid-3 · 모바일 grid-2 */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-16px">
        {METRICS.map(m => (
          <MetricTree
            key={m.key}
            metricKey={m.key}
            label={m.label}
            color={m.color}
            players={activePlayers}
            thresholds={thresholdsByMetric[m.key]}
            hoverPid={hoverPid}
            setHoverPid={setHoverPid}
            onPinClick={handlePinClick}
            pinnedPid={pinnedPid}
          />
        ))}
      </div>

      {/* 각주 */}
      <div
        className="flex flex-wrap gap-x-16px gap-y-8px text-xs pt-16px"
        style={{ borderTop: '1px solid var(--mm-rule)', color: 'var(--mm-muted)' }}
      >
        <span className="font-medium">
          눈금은 득점 100·250·500·1000·2000처럼 지표마다 정해져 있고, 리그 1위 기록에 맞춰 늘어나요.
        </span>
        <span className="font-medium">
          얼굴을 누르면 선수 카드가 열려요. 폰에서는 요약을 먼저 보여 줘요.
        </span>
      </div>

      {/* 모바일 팝오버 · 프로필 확대 + 5대 지표 요약 + 선수카드 CTA */}
      {popoverPlayer && !hoverCapable && (
        <PlayerMilestonePopover
          player={popoverPlayer}
          onClose={() => setPopoverPid(null)}
          onOpenCard={openCardFromPopover}
        />
      )}

    </div>
  )
}

// ─────── 나무 하나 ───────

const TREE_HEIGHT = 460  // px
const AVATAR = 22        // px (원형 아바타 지름)
const H_STEP = 24        // 겹칠 때 x 오프셋
const V_TOLERANCE = 18   // 세로 근접 판정
const MAX_PER_ROW = 4    // 한 y 근처에 최대 4명 노출 (초과 시 +N)

function initialsOf(name: string): string {
  if (!name) return '?'
  return name.trim().charAt(0).toUpperCase()
}

interface Placement {
  player: PlayerMilestoneData
  y: number     // 하단 기준 px
  xOffset: number
  hidden: boolean  // MAX_PER_ROW 초과 시 hidden (오버플로우 카운트에만 반영)
}

function placePlayers(
  players: PlayerMilestoneData[],
  metricKey: MetricKey,
  topThreshold: number,
): { placements: Placement[]; overflowByRow: Map<number, number> } {
  // 값 있는 선수만 → 값 desc 정렬
  const withValue = players
    .filter(p => p[metricKey] > 0)
    .sort((a, b) => b[metricKey] - a[metricKey])

  const placements: Placement[] = []
  const overflowByRow = new Map<number, number>()
  for (const p of withValue) {
    const y = (p[metricKey] / topThreshold) * TREE_HEIGHT
    // 근접 그룹 내 이미 배치된 개수 확인
    const inRow = placements.filter(pl => Math.abs(pl.y - y) < V_TOLERANCE && !pl.hidden)
    if (inRow.length >= MAX_PER_ROW) {
      // 오버플로우 · +N 뱃지에만 반영
      const rowKey = Math.round(inRow[0].y)
      overflowByRow.set(rowKey, (overflowByRow.get(rowKey) ?? 0) + 1)
      placements.push({ player: p, y, xOffset: 0, hidden: true })
      continue
    }
    // 다음 사용 가능한 x 오프셋 (같은 y 근접에 이미 있는 x 값 회피)
    const usedX = new Set(inRow.map(pl => pl.xOffset))
    let xOffset = 0
    while (usedX.has(xOffset)) xOffset += H_STEP
    placements.push({ player: p, y, xOffset, hidden: false })
  }
  return { placements, overflowByRow }
}

function MetricTree({
  metricKey,
  label,
  color,
  players,
  thresholds,
  hoverPid,
  setHoverPid,
  onPinClick,
  pinnedPid,
}: {
  metricKey: MetricKey
  label: string
  color: string
  players: PlayerMilestoneData[]
  thresholds: number[]
  hoverPid: string | null
  setHoverPid: (pid: string | null) => void
  onPinClick: (pid: string) => void
  pinnedPid: string | null
}) {
  const top = thresholds[thresholds.length - 1]
  const { placements, overflowByRow } = useMemo(
    () => placePlayers(players, metricKey, top),
    [players, metricKey, top],
  )

  // 리그 리더 (상위 1명)
  const leader = players.filter(p => p[metricKey] > 0).sort((a, b) => b[metricKey] - a[metricKey])[0]

  // 지정 선수 · 이 지표에서의 위치 (가이드 라인용 · 값 0 이면 표시 X)
  const pinnedPlayerHere = pinnedPid
    ? players.find(p => p.player_id === pinnedPid && p[metricKey] > 0)
    : null
  const pinnedY = pinnedPlayerHere
    ? (pinnedPlayerHere[metricKey] / top) * 100
    : null

  return (
    <div
      className="flex flex-col"
      style={{
        background: 'var(--mm-panel)',
        border: '1px solid var(--mm-rule)',
        borderTop: `3px solid ${color}`,
        borderRadius: 'var(--mm-radius-ctl)',
        padding: '10px 8px 12px',
      }}
    >
      {/* 헤더 · 지표 라벨 + 리그 리더 값 */}
      <div className="text-center mb-8px">
        <div
          className="font-bold text-base"
          style={{ color }}
        >
          {label}
        </div>
        {leader && (
          <div
            className="text-xs font-bold mt-4px truncate"
            style={{ color: 'var(--mm-muted)' }}
            title={`리그 1위 · ${leader.name} · ${leader[metricKey]}`}
          >
            1위 {leader[metricKey]}
          </div>
        )}
      </div>

      {/* 나무 몸통 · 세로 축 + 임계값 눈금 + 선수 핀 */}
      <div className="relative mx-auto" style={{ height: TREE_HEIGHT, width: '100%', minWidth: 140 }}>
        {/* 축 (세로 라인 · 왼쪽) */}
        <div
          className="absolute top-0 bottom-0"
          style={{
            left: 30,
            width: 2,
            background: `linear-gradient(180deg, color-mix(in srgb, ${color} 33%, transparent) 0%, color-mix(in srgb, ${color} 13%, transparent) 60%, var(--mm-rule) 100%)`,
            borderRadius: '1px',
          }}
          aria-hidden
        />

        {/* 지정 선수 가이드 라인 · 그 값 높이에 노랑 강조선 (있을 때만) */}
        {pinnedY != null && (
          <div
            className="absolute left-0 right-0 pointer-events-none"
            style={{
              bottom: `${pinnedY}%`,
              height: 2,
              background: 'var(--mm-yellow)',
              boxShadow: '0 0 8px 0 var(--mm-yellow), 0 0 2px 0 var(--mm-yellow-strong)',
              transform: 'translateY(50%)',
              zIndex: 3,
            }}
            aria-hidden
          />
        )}

        {/* 임계값 눈금 */}
        {thresholds.map((t, idx) => {
          const yPct = (t / top) * 100
          const isTop = idx === thresholds.length - 1
          return (
            <div
              key={t}
              className="absolute left-0 right-0 flex items-center pointer-events-none"
              style={{ bottom: `${yPct}%`, transform: 'translateY(50%)' }}
              aria-hidden
            >
              {/* 눈금 라벨 (좌측) */}
              <span
                className="text-xs font-bold tabular-nums pr-4px text-right"
                style={{
                  color: isTop ? color : 'var(--mm-muted)',
                  width: 26,
                }}
              >
                {t}
              </span>
              {/* 눈금선 */}
              <div
                className="flex-1"
                style={{
                  borderTop: `1px ${isTop ? 'solid' : 'dashed'} ${isTop ? color : 'var(--mm-rule)'}`,
                  opacity: isTop ? 0.9 : 0.5,
                }}
              />
            </div>
          )
        })}

        {/* 선수 핀 · 아바타 · pinned = 상시 강조 */}
        {placements.filter(p => !p.hidden).map(p => (
          <PlayerPin
            key={p.player.player_id}
            player={p.player}
            y={p.y}
            xOffset={p.xOffset}
            metricKey={metricKey}
            color={color}
            hover={hoverPid === p.player.player_id}
            pinned={pinnedPid === p.player.player_id}
            dimmed={pinnedPid != null && pinnedPid !== p.player.player_id}
            onEnter={() => setHoverPid(p.player.player_id)}
            onLeave={() => setHoverPid(null)}
            onClick={() => onPinClick(p.player.player_id)}
          />
        ))}

        {/* 오버플로우 뱃지 (+N) */}
        {[...overflowByRow.entries()].map(([y, count]) => (
          <div
            key={`overflow-${y}`}
            className="absolute pointer-events-none"
            style={{
              bottom: y,
              left: 30 + AVATAR * MAX_PER_ROW + 6,
              transform: 'translateY(50%)',
            }}
          >
            <span
              className="inline-block text-xs font-bold px-1 py-0.5"
              style={{
                background: 'var(--mm-panel-alt)',
                color: 'var(--mm-ink-soft)',
                border: '1px solid var(--mm-rule)',
                borderRadius: 'var(--mm-radius-chip)',
              }}
            >
              +{count}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function PlayerPin({
  player,
  y,
  xOffset,
  metricKey,
  color,
  hover,
  pinned,
  dimmed,
  onEnter,
  onLeave,
  onClick,
}: {
  player: PlayerMilestoneData
  y: number
  xOffset: number
  metricKey: MetricKey
  color: string
  hover: boolean
  pinned: boolean
  dimmed: boolean
  onEnter: () => void
  onLeave: () => void
  onClick: () => void
}) {
  const value = player[metricKey]
  // pinned = 상시 확대 (호버와 동일 스케일) · hover = 임시 확대
  const emphasized = hover || pinned
  const scale = emphasized ? 2.55 : 1
  // pinned 전용 링: mm-yellow · dimmed = 지정 선수 있는데 본인 아님 → 흐리게
  const borderColor = pinned ? 'var(--mm-yellow)' : color
  return (
    <button
      type="button"
      className="absolute rounded-full overflow-hidden flex items-center justify-center cursor-pointer transition-[transform,opacity] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
      style={{
        bottom: y,
        left: 30 + AVATAR / 2 + xOffset,
        width: AVATAR,
        height: AVATAR,
        transform: `translate(-50%, 50%) scale(${scale})`,
        transformOrigin: 'center center',
        background: 'var(--mm-panel-alt)',
        border: emphasized ? `2px solid ${borderColor}` : `1.5px solid ${borderColor}`,
        boxShadow: pinned
          ? `0 0 0 3px var(--mm-yellow), 0 0 0 5px var(--mm-panel), var(--mm-shadow-md)`
          : hover
            ? `0 0 0 3px var(--mm-panel), var(--mm-shadow-md)`
            : 'var(--mm-shadow-sm)',
        opacity: dimmed && !hover ? 0.28 : 1,
        filter: dimmed && !hover ? 'saturate(0.5)' : 'none',
        zIndex: pinned ? 45 : hover ? 40 : 5,
      }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onEnter}
      onBlur={onLeave}
      onClick={onClick}
      aria-label={`${player.name} · ${value} · 선수카드 열기`}
      title={`${player.name} · ${value}`}
    >
      <span
        className="absolute inset-0 flex items-center justify-center font-semibold text-xs"
        style={{ color: 'var(--mm-ink)' }}
        aria-hidden
      >
        {initialsOf(player.name)}
      </span>
      {player.photo_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={player.photo_url}
          alt=""
          loading="lazy"
          className="relative w-full h-full object-cover"
          onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
        />
      )}
      {/* 툴팁 · pinned 이거나 hover 일 때 · 이름 + 값 · scale 역보정으로 원 크기 유지 */}
      {emphasized && (
        <span
          className="absolute pointer-events-none whitespace-nowrap text-xs font-bold"
          style={{
            background: pinned ? 'var(--mm-yellow)' : 'var(--mm-black)',
            color: pinned ? 'var(--mm-black)' : 'var(--mm-yellow)',
            border: `1px solid ${pinned ? 'var(--mm-black)' : color}`,
            borderRadius: 'var(--mm-radius-chip)',
            padding: '3px 6px',
            left: '105%',
            top: '50%',
            transform: `translateY(-50%) scale(${1 / 2.55})`,
            transformOrigin: 'left center',
            zIndex: 50,
          }}
        >
          {player.name} · {value}
        </span>
      )}
    </button>
  )
}

// ─────── 모바일 팝오버 · 프로필 확대 + 5대 지표 요약 + 선수카드 CTA ───────
function PlayerMilestonePopover({
  player,
  onClose,
  onOpenCard,
}: {
  player: PlayerMilestoneData
  onClose: () => void
  onOpenCard: () => void
}) {
  // ESC 로 닫기
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-16px"
      role="dialog"
      aria-modal="true"
      aria-label={`${player.name} 마일스톤 요약`}
      onClick={onClose}
    >
      {/* 배경 딤 */}
      <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.55)' }} aria-hidden />
      {/* 팝오버 카드 */}
      <div
        className="relative mm-brand w-full max-w-sm"
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--mm-panel)',
          border: '1px solid var(--mm-rule)',
          borderRadius: 'var(--mm-radius-card)',
          boxShadow: 'var(--mm-shadow-lg)',
          overflow: 'hidden',
        }}
      >
        {/* 닫기 버튼 */}
        <button
          type="button"
          onClick={onClose}
          className="mm-press absolute top-2 right-2 p-1.5 cursor-pointer min-h-11 min-w-11 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
          style={{ color: 'var(--mm-muted)', borderRadius: 'var(--mm-radius-ctl)' }}
          aria-label="닫기"
        >
          <X size={20} />
        </button>

        {/* 프로필 확대 */}
        <div className="flex flex-col items-center pt-24px pb-16px px-16px">
          <div
            className="relative w-24 h-24 rounded-full overflow-hidden flex items-center justify-center mb-16px"
            style={{
              background: 'var(--mm-panel-alt)',
              border: `3px solid var(--mm-yellow)`,
              boxShadow: 'var(--mm-shadow-md)',
            }}
            aria-hidden
          >
            <span
              className="absolute inset-0 flex items-center justify-center font-jersey font-black text-4xl"
              style={{ color: 'var(--mm-ink)' }}
            >
              {initialsOf(player.name)}
            </span>
            {player.photo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={player.photo_url}
                alt=""
                className="relative w-full h-full object-cover"
                onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none' }}
              />
            )}
          </div>
          <div
            className="font-bold text-lg text-center"
            style={{ color: 'var(--mm-ink)', letterSpacing: '-0.005em' }}
          >
            {player.number != null ? `#${player.number} ` : ''}
            {/* 이름도 아래 CTA 와 같은 동작(팝오버를 닫고 선수 카드) — 이름은 어디서나 선수 카드로 간다(2026-10-14) */}
            <button
              type="button"
              onClick={onOpenCard}
              className="cursor-pointer underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)] rounded-[2px]"
            >
              {player.name}
            </button>
          </div>
          {positionLabelOf(player.position) && (
            <div className="text-xs font-bold mt-4px" style={{ color: 'var(--mm-muted)' }}>
              {positionLabelOf(player.position)}
            </div>
          )}
        </div>

        {/* 5대 지표 요약 */}
        <div
          className="grid grid-cols-5 gap-0"
          style={{ borderTop: '1px solid var(--mm-rule)', borderBottom: '1px solid var(--mm-rule)' }}
        >
          {METRICS.map((m, i) => (
            <div
              key={m.key}
              className="text-center py-8px"
              style={{
                borderRight: i < METRICS.length - 1 ? '1px solid var(--mm-rule)' : undefined,
              }}
            >
              <div
                className="text-xs font-bold"
                style={{ color: m.color }}
              >
                {m.label}
              </div>
              <div
                className="t-num font-bold text-lg mt-4px"
                style={{ color: 'var(--mm-ink)', letterSpacing: '-0.01em' }}
              >
                {player[m.key]}
              </div>
            </div>
          ))}
        </div>

        {/* CTA · 선수카드 열기 */}
        <button
          type="button"
          onClick={onOpenCard}
          className="mm-press w-full flex items-center justify-center gap-2 px-4 min-h-[52px] font-bold text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
          style={{
            background: 'var(--mm-yellow)',
            color: 'var(--mm-black)',
            border: 'none',
          }}
        >
          선수카드 열기
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  )
}
