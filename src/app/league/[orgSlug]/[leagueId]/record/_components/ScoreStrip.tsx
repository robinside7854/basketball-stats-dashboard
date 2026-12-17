'use client'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, BarChart3, ClipboardList, Flag, Maximize2, MoreHorizontal, RefreshCw, Zap } from 'lucide-react'
import { swatchEdge } from '@/lib/util/contrastColor'
import type { SideView } from '../_lib/sides'
import type { GameSlot, RosterPlayer, Setter } from '../_lib/types'

/** 그 경기 달 유니폼 색 칸(2026-12-04 운영진) — 팀 색은 서버가 유니폼 색으로 내려준다(lib/league/teamColor.ts) */
function UniformBar({ color }: { color: string | null | undefined }) {
  if (!color) return null
  return <span aria-hidden className="w-2 lg:w-2.5 shrink-0 self-stretch" style={{ background: color, boxShadow: swatchEdge(color) }} />
}

// 컴팩트 스코어 스트립 (기록 중) — 점수 · 교체 · 「⋯」 메뉴
//   2026-12-05 운영진(기록기 검토): 글자 없는 아이콘 넷(기록 내역·+1·교체·스탯 — 기록 내역과 스탯이 같은 그림이었다)을
//   「교체」 하나 + 「⋯」 메뉴로. 패드 아래에 있던 「가로 전체화면」·「경기 마감」도 이 메뉴로 옮겼다.
//   (2단계) 마감은 이 메뉴 한 곳 · 「화면 좌우 반전」도 여기(기록 중 폰에서 닿게).
export default function ScoreStrip({
  selectedSlot, homeRoster, awayRoster, leftSide, rightSide, sideView,
  setShowGameLog, setPlusOneConflict, setShowPlusOneModal, setShowSubModal, setShowBoxscoreModal,
  openCompleteModal, sidesFlipped, toggleQuarterSides, canFlipSides,
}: {
  selectedSlot: GameSlot
  homeRoster: RosterPlayer[]
  awayRoster: RosterPlayer[]
  currentQuarter: number
  /** 영상 한 편 = 한 쿼터인 경기 — 팀파울 옆 「1Q」 표기를 감춘다 */
  hideQuarterLabel?: boolean
  leftSide: 'home' | 'away'
  rightSide: 'home' | 'away'
  sideView: (side: 'home' | 'away') => SideView
  setShowGameLog: Setter<boolean>
  setPlusOneConflict: Setter<{ teamName: string; players: RosterPlayer[] } | null>
  setShowPlusOneModal: Setter<boolean>
  setShowSubModal: Setter<boolean>
  setShowBoxscoreModal: Setter<boolean>
  openCompleteModal: () => Promise<void>
  sidesFlipped: boolean
  toggleQuarterSides: () => Promise<void>
  canFlipSides: boolean
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    function onDown(e: PointerEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setMenuOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey) }
  }, [menuOpen])

  const hasPlusOne = [...homeRoster, ...awayRoster].some(p => p.plus_one)
  function openPlusOne() {
    const homePO = homeRoster.filter(p => p.plus_one)
    const awayPO = awayRoster.filter(p => p.plus_one)
    const conflict = homePO.length >= 2
      ? { teamName: selectedSlot?.home_team?.name ?? '홈팀', players: homePO }
      : awayPO.length >= 2
      ? { teamName: selectedSlot?.away_team?.name ?? '어웨이팀', players: awayPO }
      : { teamName: '플러스원', players: [...homePO, ...awayPO] }
    setPlusOneConflict(conflict)
    setShowPlusOneModal(true)
  }
  const item = 'w-full flex items-center gap-2 px-3 min-h-11 text-sm font-bold text-left text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-panel-alt)] cursor-pointer break-keep'
  const run = (f: () => void) => () => { setMenuOpen(false); f() }

  return (
    <div className="relative" ref={menuRef}>
    {/* 흰 바탕(2026-12-17 운영진 — 나무 배경에 팀 이름·점수가 묻혔다) */}
    <div className="bg-[#fff] border border-[color:var(--mm-rule)] rounded-xl overflow-hidden">
      <div className="flex items-stretch min-h-11">
        {/* 좌우는 이 쿼터의 코트 배치를 따른다(위 스코어보드와 같은 sideView) */}
        <UniformBar color={sideView(leftSide).team?.color} />
        {/* 폰은 이름 위 · 점수 아래(5글자 팀 이름 + 세 자리 점수가 반쪽 칸을 넘쳤다, 2026-12-04) */}
        <div className="flex-1 min-w-0 py-1.5 px-2 lg:py-2 lg:px-3 flex flex-col items-end gap-0.5 sm:flex-row sm:items-center sm:gap-1.5 lg:gap-2">
          <span className="text-xs font-bold whitespace-nowrap text-[color:var(--mm-ink)]">
            {sideView(leftSide).team?.name ?? (leftSide === 'home' ? '홈팀' : '어웨이팀')}
          </span>
          <span className="text-2xl font-black text-[color:var(--mm-ink)] tabular-nums leading-none sm:ml-auto">
            {sideView(leftSide).score}
          </span>
        </div>
        <div className="flex flex-col items-center justify-center px-2 border-x border-[color:var(--mm-rule)] shrink-0">
          <span className="hidden sm:inline text-xs text-green-600 font-bold tracking-widest">LIVE</span>
          <span className="text-sm text-[color:var(--mm-muted)] font-black leading-none">:</span>
        </div>
        <div className="flex-1 min-w-0 py-1.5 px-2 lg:py-2 lg:px-3 flex flex-col-reverse items-start gap-0.5 sm:flex-row sm:items-center sm:gap-1.5 lg:gap-2">
          <span className="text-2xl font-black text-[color:var(--mm-ink)] tabular-nums leading-none sm:mr-auto">
            {sideView(rightSide).score}
          </span>
          <span className="text-xs font-bold whitespace-nowrap text-[color:var(--mm-ink)]">
            {sideView(rightSide).team?.name ?? (rightSide === 'home' ? '홈팀' : '어웨이팀')}
          </span>
        </div>
        <UniformBar color={sideView(rightSide).team?.color} />
        <button
          type="button"
          onClick={() => setShowSubModal(true)}
          className="border-l border-[color:var(--mm-rule)] px-3 min-h-11 inline-flex items-center gap-1 text-sm font-bold text-[color:var(--mm-ink)] cursor-pointer shrink-0"
        >
          <RefreshCw size={16} aria-hidden />교체
        </button>
        <button
          type="button"
          onClick={() => setMenuOpen(v => !v)}
          aria-label="더 보기 메뉴"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className="border-l border-[color:var(--mm-rule)] min-w-11 min-h-11 inline-flex items-center justify-center text-[color:var(--mm-ink)] cursor-pointer shrink-0"
        >
          <MoreHorizontal size={20} aria-hidden />
        </button>
      </div>
      {/* 팀 파울 줄은 2026-11-09 운영진 결정으로 뺐다 — 미라클은 파울을 기록하지 않는다(파울 버튼은 2026-11-03 제거). */}
    </div>
    {/* 메뉴는 점수줄 오른쪽 끝 아래 — 점수줄 안쪽에 붙어 화면 밖으로 나가지 않는다(폭 13rem · 화면 폭 상한) */}
    {menuOpen && (
      <div role="menu" className="absolute right-0 top-full mt-1 z-40 w-52 max-w-[calc(100vw-16px)] py-1 rounded-xl border border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)]" style={{ boxShadow: 'var(--mm-shadow-lg)' }}>
        <button type="button" role="menuitem" className={item} onClick={run(() => setShowGameLog(true))}><ClipboardList size={16} aria-hidden />기록 내역</button>
        <button type="button" role="menuitem" className={item} onClick={run(() => setShowBoxscoreModal(true))}><BarChart3 size={16} aria-hidden />이 경기 스탯</button>
        {hasPlusOne && <button type="button" role="menuitem" className={item} onClick={run(openPlusOne)}><Zap size={16} aria-hidden />+1 선수 설정</button>}
        {canFlipSides && <button type="button" role="menuitem" className={item} onClick={run(() => { void toggleQuarterSides() })}><ArrowLeftRight size={16} aria-hidden />좌우 바꾸기{sidesFlipped ? ' · 켜짐' : ''}</button>}
        <button type="button" role="menuitem" className={`${item} lg:hidden`} onClick={run(() => { void toggleLandscape() })}><Maximize2 size={16} aria-hidden />가로 전체화면</button>
        <div className="my-1 border-t border-[color:var(--mm-rule)]" />
        <button type="button" role="menuitem" className={item} style={{ color: 'var(--mm-live-bg)' }} onClick={run(() => { void openCompleteModal() })}><Flag size={16} aria-hidden />경기 마감</button>
      </div>
    )}
    </div>
  )
}

// 가로 전체화면(2026-11-14 운영진) — 폰을 눕히면 왼쪽 영상 · 오른쪽 기록기. 안드로이드는 화면 방향도 가로로 고정한다
//   (아이폰 브라우저는 고정을 막아 두어 폰을 직접 눕히면 된다 — 눕히기만 해도 같은 배치가 된다).
async function toggleLandscape() {
  try {
    if (document.fullscreenElement) {
      try { (screen.orientation as ScreenOrientation & { unlock?: () => void }).unlock?.() } catch {}
      await document.exitFullscreen()
      return
    }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    try { await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape') } catch {}
  } catch { /* 전체화면을 막은 브라우저(아이폰) — 폰을 눕히면 같은 배치가 된다 */ }
}
