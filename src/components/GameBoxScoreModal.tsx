'use client'
import { useEffect, useMemo, useState } from 'react'
import { X, Play } from 'lucide-react'
import StatBoxTable from '@/components/boxscore/StatBoxTable'
import PlayerDetailModal from '@/components/roster/PlayerDetailModal'
import type { PlayerBoxScore } from '@/types/database'
import { extractYouTubeId } from '@/lib/youtube/utils'
import { tournamentShortName } from '@/lib/tournament/shortName'

interface GameInfo {
  game_id: string
  date: string
  opponent: string
  our_score: number
  opponent_score: number
  round?: string | null
  tournament_name?: string | null
}

interface TimelineEvent {
  id: string
  quarter: number
  video_timestamp: number | null
  type: string
  result: string | null
  points: number | null
  player_id: string | null
  player_name: string | null
  player_number: string | null
  related_player_id: string | null
  related_player_name: string | null
}

interface FourFactors {
  efg_pct: number
  tov_pct: number
  orb_pct: number
  ft_rate: number
}

interface Props {
  gameInfo: GameInfo
  onClose: () => void
  onPlayerClick?: (playerId: string) => void
}

function formatTime(sec: number | null | undefined): string {
  if (sec == null || !isFinite(sec) || sec < 0) return '--:--'
  const s = Math.floor(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${r.toString().padStart(2, '0')}`
  return `${m.toString().padStart(2, '0')}:${r.toString().padStart(2, '0')}`
}

type EventStyle = { badge: string; badgeClass: string; label: string; labelClass: string }
function formatEvent(e: TimelineEvent): EventStyle | null {
  const made = e.result === 'made'
  const playerLabel = e.player_name ? `${e.player_name}` : '선수'
  const assist = e.related_player_name ? ` · A: ${e.related_player_name}` : ''

  switch (e.type) {
    case 'shot_3p':
      return {
        badge: made ? '3P+' : '3P-',
        badgeClass: made ? 'bg-purple-900/60 text-purple-300' : 'bg-gray-800 text-gray-500',
        label: `${playerLabel} 3점슛 ${made ? '성공' : '실패'}${made ? assist : ''}`,
        labelClass: made ? 'text-white' : 'text-gray-500',
      }
    case 'shot_2p_mid':
    case 'shot_layup':
    case 'shot_post': {
      const names: Record<string, string> = { shot_2p_mid: '중거리', shot_layup: '레이업', shot_post: '골밑슛' }
      return {
        badge: made ? '2P+' : '2P-',
        badgeClass: made ? 'bg-green-900/60 text-green-300' : 'bg-gray-800 text-gray-500',
        label: `${playerLabel} ${names[e.type]} ${made ? '성공' : '실패'}${made ? assist : ''}`,
        labelClass: made ? 'text-white' : 'text-gray-500',
      }
    }
    case 'free_throw':
      return {
        badge: made ? 'FT+' : 'FT-',
        badgeClass: made ? 'bg-blue-900/60 text-blue-300' : 'bg-gray-800 text-gray-500',
        label: `${playerLabel} 자유투 ${made ? '성공' : '실패'}`,
        labelClass: made ? 'text-white' : 'text-gray-500',
      }
    case 'oreb':
      return { badge: 'OREB', badgeClass: 'bg-orange-900/60 text-orange-300', label: `${playerLabel} 공격 리바운드`, labelClass: 'text-white' }
    case 'dreb':
      return { badge: 'DREB', badgeClass: 'bg-orange-900/60 text-orange-300', label: `${playerLabel} 수비 리바운드`, labelClass: 'text-white' }
    case 'steal':
      return { badge: 'STL', badgeClass: 'bg-green-900/60 text-green-300', label: `${playerLabel} 스틸`, labelClass: 'text-white' }
    case 'block':
      return { badge: 'BLK', badgeClass: 'bg-indigo-900/60 text-indigo-300', label: `${playerLabel} 블록`, labelClass: 'text-white' }
    case 'turnover':
      return { badge: 'TOV', badgeClass: 'bg-red-900/60 text-red-300', label: `${playerLabel} 턴오버`, labelClass: 'text-white' }
    case 'foul':
      return { badge: 'PF', badgeClass: 'bg-yellow-900/60 text-yellow-300', label: `${playerLabel} 파울`, labelClass: 'text-white' }
    case 'opp_score':
      return {
        badge: `OPP+${e.points ?? 2}`,
        badgeClass: 'bg-red-950/60 text-red-400 border border-red-900/40',
        label: `상대팀 득점 ${e.points ?? 2}점`,
        labelClass: 'text-red-300',
      }
    case 'sub_in':
      return { badge: 'IN', badgeClass: 'bg-teal-900/60 text-teal-300', label: `${playerLabel} 교체 투입`, labelClass: 'text-gray-400' }
    case 'sub_out':
      return { badge: 'OUT', badgeClass: 'bg-gray-800 text-gray-400', label: `${playerLabel} 교체 퇴장`, labelClass: 'text-gray-400' }
    case 'assist':
      return { badge: 'AST', badgeClass: 'bg-blue-900/60 text-blue-300', label: `${playerLabel} 어시스트`, labelClass: 'text-white' }
    default:
      return null
  }
}

// 박스스코어 표 = 공용 `StatBoxTable`(경기 탭 박스스코어와 같은 표, 2026-12-22)

// Four Factors 게이지. max 는 지표마다 따로 준다(eFG% 70 / TOV% 30 / ORB% 60 / FTr 0.5) —
// 실제 범위가 다르므로 공용 척도를 쓰면 안 된다.
//
// lowerBetter: 막대가 길수록 좋다는 시각 언어가 기본값인데 TOV%(턴오버율)만 방향이 반대다.
//   전부 같은 파란 막대로 두면 TOV% 25%(거의 꽉 찬 막대)가 eFG% 55%(비슷하게 찬 막대)와
//   똑같이 '잘 채웠다'로 읽힌다. 색을 붉은 계열로 뒤집고 라벨에 ↓ 를 붙여 방향을 밝힌다.
//   (2026-08-15)
function FactorBar({ label, value, suffix, max, help, lowerBetter = false }: {
  label: string; value: number; suffix: string; max: number; help: string; lowerBetter?: boolean
}) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100))
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1">
        <span className="text-xs text-gray-400 font-medium break-keep">
          {label}
          {lowerBetter && <span className="ml-1 text-[11px] text-orange-400 font-normal whitespace-nowrap">↓ 낮을수록 좋음</span>}
        </span>
        <span className="text-sm font-bold font-mono text-white">{value.toFixed(suffix === '%' ? 1 : 3)}{suffix}</span>
      </div>
      <div className="w-full h-1.5 bg-gray-800 rounded-full overflow-hidden">
        <div
          className={`h-full bg-gradient-to-r ${lowerBetter ? 'from-orange-600 to-red-400' : 'from-blue-500 to-cyan-400'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-[10px] text-gray-600 mt-1">{help}</p>
    </div>
  )
}

export default function GameBoxScoreModal({ gameInfo, onClose, onPlayerClick }: Props) {
  const [boxScores, setBoxScores] = useState<PlayerBoxScore[]>([])
  const [teamTotals, setTeamTotals] = useState<Partial<PlayerBoxScore>>({})
  const [fourFactors, setFourFactors] = useState<FourFactors | null>(null)
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [game, setGame] = useState<{ youtube_url: string | null; youtube_start_offset: number } | null>(null)
  const [loading, setLoading] = useState(true)
  const [internalPlayerModal, setInternalPlayerModal] = useState<string | null>(null)
  const [tab, setTab] = useState<'box' | 'timeline'>('box')
  const [quarterPts, setQuarterPts] = useState<Record<string, Record<number, number>>>({})
  const [jumpTo, setJumpTo] = useState<number | null>(null)

  function handlePlayerClick(playerId: string) {
    if (onPlayerClick) onPlayerClick(playerId)
    else setInternalPlayerModal(playerId)
  }

  useEffect(() => {
    fetch(`/api/stats/${gameInfo.game_id}`)
      .then(r => r.json())
      .then(d => {
        setBoxScores(d.boxScores || [])
        setTeamTotals(d.teamTotals || {})
        setQuarterPts(d.quarterPts || {})
        setFourFactors(d.fourFactors || null)
        setEvents(d.events || [])
        setGame(d.game || null)
        setLoading(false)
      })
  }, [gameInfo.game_id])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  const videoId = useMemo(() => game?.youtube_url ? extractYouTubeId(game.youtube_url) : null, [game])

  const timelineEvents = useMemo(
    () => events.filter(e => e.type !== 'quarter_start' && e.type !== 'quarter_end'),
    [events]
  )

  const isWin = gameInfo.our_score > gameInfo.opponent_score

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center sm:p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      <div className="relative z-10 w-full max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[90vh] bg-gray-950 border-0 sm:border border-gray-800 rounded-none sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 pt-safe-or-3 pb-3 border-b border-gray-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className={`text-xs font-bold px-2 py-0.5 rounded-full shrink-0 ${isWin ? 'bg-green-900/60 text-green-400' : 'bg-red-900/60 text-red-400'}`}>
              {isWin ? '승' : '패'}
            </span>
            <div className="min-w-0">
              <span className="text-white font-bold">
                {gameInfo.our_score}
                <span className="text-gray-500 mx-2 font-normal">vs</span>
                {gameInfo.opponent_score}
              </span>
              <span className="ml-2 text-gray-400 text-sm">vs {gameInfo.opponent}</span>
            </div>
            <div className="text-xs text-gray-400 truncate hidden sm:block">
              {gameInfo.date}
              {gameInfo.round && ` · ${gameInfo.round}`}
              {gameInfo.tournament_name && ` · ${tournamentShortName(gameInfo.tournament_name)}`}
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors rounded-lg hover:bg-gray-800 shrink-0 inline-flex items-center justify-center min-h-11 min-w-11">
            <X size={20} />
          </button>
        </div>

        <div className="flex border-b border-gray-800 shrink-0 bg-gray-950">
          {([
            { id: 'box', label: '박스스코어' },
            { id: 'timeline', label: `타임라인${timelineEvents.length > 0 ? ` (${timelineEvents.length})` : ''}` },
          ] as const).map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-5 py-2.5 text-xs font-bold border-b-2 transition-colors ${tab === t.id ? 'border-blue-500 text-white' : 'border-transparent text-gray-500 hover:text-gray-300'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="overflow-auto flex-1">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-gray-500">
              <div className="text-center"><div className="text-3xl mb-3">🏀</div><p>로딩 중...</p></div>
            </div>
          ) : tab === 'box' ? (
            <div className="p-4 space-y-5">
              {boxScores.length === 0 ? (
                <div className="text-center py-16 text-gray-500">기록된 데이터가 없습니다</div>
              ) : (
                <>
                  <StatBoxTable rows={boxScores} totals={teamTotals} onPlayer={handlePlayerClick} quarterPts={quarterPts} />

                  {fourFactors && (
                    <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
                      <div className="flex items-baseline justify-between mb-3">
                        <h3 className="text-sm font-semibold text-gray-300">팀 효율 분석 (Four Factors)</h3>
                        <span className="text-[10px] text-gray-600">Dean Oliver</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <FactorBar label="eFG% (실야투율)" value={fourFactors.efg_pct} suffix="%" max={70} help="3점 가중한 슛 효율" />
                        <FactorBar label="TOV% (턴오버율)" value={fourFactors.tov_pct} suffix="%" max={30} help="점유당 턴오버 비율" lowerBetter />
                        <FactorBar label="ORB% (공격RB 비중)" value={fourFactors.orb_pct} suffix="%" max={60} help="리바운드 중 공격 비율" />
                        <FactorBar label="FT/FGA (자유투 유도)" value={fourFactors.ft_rate} suffix="" max={0.5} help="FGA 대비 FTA" />
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-gray-600 text-center">이름 클릭 시 선수 상세 정보가 열립니다</p>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col">
              {videoId ? (
                <div className="bg-black shrink-0 sticky top-0 z-10">
                  <div className="aspect-video max-h-[320px] mx-auto">
                    <iframe
                      key={`${videoId}-${jumpTo ?? 'init'}`}
                      src={`https://www.youtube.com/embed/${videoId}?start=${Math.floor(jumpTo ?? game?.youtube_start_offset ?? 0)}${jumpTo != null ? '&autoplay=1' : ''}`}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                </div>
              ) : (
                <div className="bg-gray-900 border-b border-gray-800 px-4 py-3 text-xs text-gray-500 shrink-0">
                  이 경기에는 YouTube 영상이 등록되지 않아 재생 점프를 사용할 수 없습니다.
                </div>
              )}
              <div className="p-4">
                {timelineEvents.length === 0 ? (
                  <div className="text-center py-16 text-gray-500">이벤트가 없습니다</div>
                ) : (
                  <ol className="space-y-1">
                    {timelineEvents.map(e => {
                      const style = formatEvent(e)
                      if (!style) return null
                      const canJump = videoId != null && e.video_timestamp != null && e.video_timestamp > 0
                      return (
                        <li key={e.id} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-gray-900/60 transition-colors">
                          <span className="text-[10px] text-gray-600 font-mono w-8 shrink-0 text-center">Q{e.quarter}</span>
                          <span className="text-[10px] text-gray-500 font-mono w-14 shrink-0 text-right">{formatTime(e.video_timestamp)}</span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded w-12 shrink-0 text-center ${style.badgeClass}`}>{style.badge}</span>
                          <span className={`text-xs flex-1 min-w-0 truncate ${style.labelClass}`}>{style.label}</span>
                          {canJump && (
                            <button
                              onClick={() => setJumpTo(e.video_timestamp!)}
                              className="shrink-0 rounded text-gray-500 hover:text-blue-400 hover:bg-gray-800 transition-colors inline-flex items-center justify-center min-h-11 min-w-11"
                              title="영상 이 시점으로 이동"
                            >
                              <Play size={14} />
                            </button>
                          )}
                        </li>
                      )
                    })}
                  </ol>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {internalPlayerModal && (
        <PlayerDetailModal
          playerId={internalPlayerModal}
          onClose={() => setInternalPlayerModal(null)}
        />
      )}
    </div>
  )
}
