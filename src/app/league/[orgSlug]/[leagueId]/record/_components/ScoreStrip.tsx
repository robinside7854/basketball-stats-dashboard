import { ClipboardList, RefreshCw, Zap } from 'lucide-react'
import { swatchEdge } from '@/lib/util/contrastColor'
import type { SideView } from '../_lib/sides'
import type { GameSlot, RosterPlayer, Setter } from '../_lib/types'

/** 그 경기 달 유니폼 색 칸(2026-12-04 운영진) — 팀 색은 서버가 유니폼 색으로 내려준다(lib/league/teamColor.ts) */
function UniformBar({ color }: { color: string | null | undefined }) {
  if (!color) return null
  return <span aria-hidden className="w-2 lg:w-2.5 shrink-0 self-stretch" style={{ background: color, boxShadow: swatchEdge(color) }} />
}

// 컴팩트 스코어 스트립 (기록 중) — 점수 · 기록 내역 · +1 · 교체 · 스탯 + 지금 쿼터 팀파울
export default function ScoreStrip({
  selectedSlot, homeRoster, awayRoster, leftSide, rightSide, sideView,
  setShowGameLog, setPlusOneConflict, setShowPlusOneModal, setShowSubModal, setShowBoxscoreModal,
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
  teamFoulsOf: (teamId: string | null | undefined) => number
  setShowGameLog: Setter<boolean>
  setPlusOneConflict: Setter<{ teamName: string; players: RosterPlayer[] } | null>
  setShowPlusOneModal: Setter<boolean>
  setShowSubModal: Setter<boolean>
  setShowBoxscoreModal: Setter<boolean>
}) {
  return (
    <div className="bg-[color:var(--mm-ground)] border border-[color:var(--mm-rule)] rounded-xl overflow-hidden">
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
          <span className="hidden sm:inline text-xs text-green-400 font-bold tracking-widest">LIVE</span>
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
          onClick={() => setShowGameLog(true)}
          className="border-l border-[color:var(--mm-rule)] px-3 min-h-11 flex items-center gap-1 text-xs text-[color:var(--mm-ink)] hover:text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-panel-alt)]/60 cursor-pointer transition-colors shrink-0"
        >
          <ClipboardList size={14} />
          <span className="hidden sm:inline">기록 내역</span>
        </button>
        {/* 플러스원 선수 재설정 버튼 — plus_one 선수가 있을 때만 표시 */}
        {[...homeRoster, ...awayRoster].some(p => p.plus_one) && (
          <button
            onClick={() => {
              const homePO = homeRoster.filter(p => p.plus_one)
              const awayPO = awayRoster.filter(p => p.plus_one)
              const conflict = homePO.length >= 2
                ? { teamName: selectedSlot?.home_team?.name ?? '홈팀', players: homePO }
                : awayPO.length >= 2
                ? { teamName: selectedSlot?.away_team?.name ?? '어웨이팀', players: awayPO }
                : { teamName: '플러스원', players: [...homePO, ...awayPO] }
              setPlusOneConflict(conflict)
              setShowPlusOneModal(true)
            }}
            className="border-l border-[color:var(--mm-rule)] px-2.5 flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300 hover:bg-[color:var(--mm-panel-alt)]/60 cursor-pointer transition-colors shrink-0"
            title="플러스원 선수 설정"
          >
            <Zap size={14} aria-hidden />
            <span className="hidden sm:inline">+1</span>
          </button>
        )}
        <button
          onClick={() => setShowSubModal(true)}
          className="border-l border-[color:var(--mm-rule)] px-2.5 flex items-center gap-1 text-xs text-orange-400 hover:text-orange-300 hover:bg-[color:var(--mm-panel-alt)]/60 cursor-pointer transition-colors shrink-0"
        >
          <RefreshCw size={14} />
          <span className="hidden sm:inline">교체</span>
        </button>
        <button
          onClick={() => setShowBoxscoreModal(true)}
          className="border-l border-[color:var(--mm-rule)] px-2.5 flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 hover:bg-[color:var(--mm-panel-alt)]/60 cursor-pointer transition-colors shrink-0"
        >
          <ClipboardList size={14} />
          <span className="hidden sm:inline">스탯</span>
        </button>
      </div>
      {/* 팀 파울 줄은 2026-11-09 운영진 결정으로 뺐다 — 미라클은 파울을 기록하지 않는다(파울 버튼은 2026-11-03 제거). */}
    </div>
  )
}
