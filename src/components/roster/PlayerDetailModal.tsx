'use client'
import React, { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { X, Camera, Medal, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { LineChart, Line, BarChart, Bar, Cell, LabelList, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import type { Player, PlayerBoxScore, Tournament } from '@/types/database'
import { CLUB_BASELINE } from '@/lib/stats/shootingBaseline'
import { tournamentShortName, tournamentShortParts } from '@/lib/tournament/shortName'
import { SegBoard } from '@/components/league/ui/SegBoard'

const GameBoxScoreModal = dynamic(() => import('@/components/GameBoxScoreModal'), { ssr: false })
const HalfCourtShotChart = dynamic(() => import('@/components/league/HalfCourtShotChart'), { ssr: false })

interface ShotStat { label: string; made: number; attempted: number; pct: number }

const SHOT_COLORS: Record<string, string> = {
  shot_post: '#ef4444',
  shot_layup: '#f97316',
  shot_2p_mid: '#eab308',
  shot_3p: '#3b82f6',
}

function ShotStyleChart({ breakdown, total }: { breakdown: Record<string, ShotStat>; total: number }) {
  if (total === 0) return <div className="text-[var(--mm-muted)] text-xs py-16px">기록 없음</div>
  const types = Object.entries(breakdown)
    .filter(([, s]) => s.attempted > 0)
    .sort((a, b) => b[1].attempted - a[1].attempted)
  return (
    <div className="w-full">
      {/* 스택바 */}
      <div className="flex h-5 rounded-lg overflow-hidden mb-16px gap-px">
        {types.map(([type, s]) => (
          <div
            key={type}
            style={{ width: `${(s.attempted / total) * 100}%`, backgroundColor: SHOT_COLORS[type] ?? '#6b7280' }}
            title={`${s.label} ${Math.round((s.attempted / total) * 1000) / 10}%`}
          />
        ))}
      </div>
      {/* 개별 비율바 — 트랙(부모) 고정폭 + 막대(자식) scaleX */}
      <div className="space-y-8px">
        {types.map(([type, s]) => {
          const pct = Math.round((s.attempted / total) * 1000) / 10
          return (
            <div key={type} className="flex items-center gap-8px">
              <div className="w-14 text-xs text-[var(--mm-muted)] text-right shrink-0">{s.label}</div>
              <div className="flex-1 bg-[var(--mm-panel-alt)] rounded-full h-2 overflow-hidden">
                <div
                  className="h-2 w-full rounded-full origin-left transition-transform"
                  style={{ transform: `scaleX(${pct / 100})`, backgroundColor: SHOT_COLORS[type] ?? '#6b7280' }}
                />
              </div>
              <div className="w-10 text-xs font-bold text-right shrink-0" style={{ color: SHOT_COLORS[type] ?? '#9ca3af' }}>{pct}%</div>
            </div>
          )
        })}
      </div>
      <div className="text-xs text-[var(--mm-muted)] mt-16px">총 {total}회 시도</div>
    </div>
  )
}

interface RecentGame {
  game_id: string; date: string; opponent: string; round: string | null
  our_score: number; opponent_score: number; tournament_name: string | null
  stats: PlayerBoxScore | null
}
interface GameDetail {
  game_id: string; date: string; opponent: string; round: string | null
  our_score: number; opponent_score: number
  stats: PlayerBoxScore | null
}
interface TournamentStat {
  tournament: Tournament; games_played: number
  stats: (PlayerBoxScore & { pts_avg: number; reb_avg: number; ast_avg: number; stl_avg: number; blk_avg: number; tov_avg: number }) | null
  games: GameDetail[]
}

// mm-brand: 포지션 뱃지도 통일 톤 (뮤트 배경 + 잉크 라벨) — league/PlayerQuickViewModal.tsx 관례 재사용
const POSITION_BADGE_CLASS = 'bg-[var(--mm-panel-alt)] text-[var(--mm-ink)] border border-[var(--mm-rule)]'
const FIELD_SHOT_TYPES = ['shot_post', 'shot_layup', 'shot_2p_mid', 'shot_3p']

function calcAge(birthdate?: string) {
  if (!birthdate) return null
  const today = new Date(), bd = new Date(birthdate)
  let age = today.getFullYear() - bd.getFullYear()
  if (today.getMonth() < bd.getMonth() || (today.getMonth() === bd.getMonth() && today.getDate() < bd.getDate())) age--
  return age
}

interface Props {
  playerId: string
  team?: string
  onClose: () => void
  onPlayerUpdate?: (player: Player) => void
}

export default function PlayerDetailModal({ playerId, team, onClose, onPlayerUpdate }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [player, setPlayer] = useState<Player | null>(null)
  const [recentGames, setRecentGames] = useState<RecentGame[]>([])
  const [shotBreakdown, setShotBreakdown] = useState<Record<string, ShotStat>>({})
  const [totalShots, setTotalShots] = useState(0)
  const [freeThrow, setFreeThrow] = useState<ShotStat | null>(null)
  const [tournamentStats, setTournamentStats] = useState<TournamentStat[]>([])
  const [uploading, setUploading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [expandedTournament, setExpandedTournament] = useState<string | null>(null)
  const [teamRankings, setTeamRankings] = useState<Record<string, { rank: number; isTie: boolean }>>({})
  const [chartMetric, setChartMetric] = useState<'PPG' | 'RPG' | 'APG' | 'FG%' | '3P%'>('PPG')
  const [quarterPts, setQuarterPts] = useState<{ q1: number; q2: number; q3: number; q4: number; ot?: number; gp?: number } | null>(null)
  const [boxScoreGame, setBoxScoreGame] = useState<{ game_id: string; date: string; opponent: string; round: string | null; our_score: number; opponent_score: number; tournament_name: string } | null>(null)
  const [mobileTab, setMobileTab] = useState<'careerHigh' | 'offense' | 'tournaments'>('careerHigh')
  const [splits, setSplits] = useState<{
    wins: { gp: number; pts_avg: number; reb_avg: number; ast_avg: number; fg_pct: number; fg3_pct: number; gmsc_avg: number } | null
    losses: { gp: number; pts_avg: number; reb_avg: number; ast_avg: number; fg_pct: number; fg3_pct: number; gmsc_avg: number } | null
    byRound: Array<{ name: string; gp: number; pts_avg: number; reb_avg: number; ast_avg: number; fg_pct: number; fg3_pct: number; gmsc_avg: number }>
  } | null>(null)
  type CourtZone = { m: number; a: number; fg_pct: number }
  const EMPTY_COURT_ZONES = { post: { m: 0, a: 0, fg_pct: 0 }, layup: { m: 0, a: 0, fg_pct: 0 }, mid: { m: 0, a: 0, fg_pct: 0 }, three: { m: 0, a: 0, fg_pct: 0 } }
  const [courtZones, setCourtZones] = useState<{ post: CourtZone; layup: CourtZone; mid: CourtZone; three: CourtZone }>(EMPTY_COURT_ZONES)

  useEffect(() => {
    fetch(`/api/players/${playerId}/stats`)
      .then(r => r.json())
      .then(d => {
        setPlayer(d.player)
        setRecentGames(d.recentGames || [])
        setShotBreakdown(d.shotBreakdown || {})
        setTotalShots(d.totalShotAttempts || 0)
        setFreeThrow(d.freeThrow || null)
        setTournamentStats(d.tournamentStats || [])
        setQuarterPts(d.quarterPts ?? null)
        setSplits(d.splits ?? null)
        setCourtZones(d.courtZones ?? EMPTY_COURT_ZONES)
        setLoading(false)
      })
  }, [playerId])

  // 팀 내 랭킹 (선수 뱃지·도감은 2026-10-05 사용자 요청으로 삭제)
  useEffect(() => {
    fetch(`/api/stats/season${team ? `?team=${team}` : ''}`)
      .then(r => r.json())
      .then(data => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const active = (data.players ?? []).filter((p: any) => p.games_played > 0)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        function rank(getValue: (p: any) => number) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const sorted = [...active].sort((a: any, b: any) => getValue(b) - getValue(a))
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const me = sorted.find((p: any) => p.player_id === playerId)
          if (!me) return null
          const val = getValue(me)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const idx = sorted.findIndex((p: any) => getValue(p) === val)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          return { rank: idx + 1, isTie: sorted.filter((p: any) => getValue(p) === val).length > 1 }
        }
        setTeamRankings({
          ppg: rank(p => p.pts_avg) ?? { rank: 0, isTie: false },
          rpg: rank(p => p.reb_avg) ?? { rank: 0, isTie: false },
          apg: rank(p => p.ast_avg) ?? { rank: 0, isTie: false },
          stl: rank(p => p.games_played > 0 ? p.stl / p.games_played : 0) ?? { rank: 0, isTie: false },
          blk: rank(p => p.games_played > 0 ? p.blk / p.games_played : 0) ?? { rank: 0, isTie: false },
        })

      })
  }, [playerId, team])

  // ESC 키로 닫기
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  // 스크롤 잠금
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !player) return
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('playerId', playerId)
      const res = await fetch('/api/players/upload-photo', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '업로드 실패')
      setPlayer(prev => prev ? { ...prev, photo_url: data.url } : prev)
      onPlayerUpdate?.({ ...player, photo_url: data.url })
      toast.success('사진이 등록되었습니다')
    } catch (err) {
      toast.error(`사진 업로드 실패: ${(err as Error).message}`)
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center sm:p-16px"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      {/* 배경 딤 */}
      <div className="absolute inset-0 bg-[var(--mm-ink)]/70 backdrop-blur-sm" onClick={onClose} />

      {/* 모달 */}
      <div className="relative z-10 w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[90vh] bg-[var(--mm-panel)] border-0 sm:border border-[var(--mm-rule)] rounded-none sm:rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        {/* 헤더 닫기 버튼 */}
        <div className="flex items-center justify-between px-16px pt-safe-or-3 pb-16px border-b border-[var(--mm-rule)] shrink-0">
          <span className="text-sm text-[var(--mm-muted)] font-medium">
            {player ? <><span className="text-[var(--mm-yellow-strong)] font-bold">#{player.number}</span> <span className="text-[var(--mm-ink)]">{player.name}</span></> : '선수 상세 정보'}
          </span>
          <button onClick={onClose} className="text-[var(--mm-muted)] hover:text-[var(--mm-ink)] transition-colors rounded-lg hover:bg-[var(--mm-panel-alt)] inline-flex items-center justify-center min-h-11 min-w-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)]" aria-label="닫기">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* 스크롤 영역 */}
        <div className="overflow-y-auto flex-1 p-16px space-y-24px">
          {loading ? (
            <div className="flex items-center justify-center py-24 text-[var(--mm-muted)]">
              <div className="text-center"><Loader2 size={24} className="mx-auto mb-16px animate-spin" aria-hidden="true" /><p>로딩 중...</p></div>
            </div>
          ) : !player ? (
            <div className="text-center py-24 text-[var(--mm-muted)]">선수를 찾을 수 없습니다</div>
          ) : (
            <>
              {/* === NBA 스타일 배너 (고정 다크 배경 — 사이트 테마와 무관하게 항상 어둡게 디자인된 카드, 내부 흰/유색 텍스트는 그대로 유지) === */}
              {(() => {
                const totalGP = tournamentStats.reduce((s, t) => s + t.games_played, 0)
                const totalPts = tournamentStats.reduce((s, t) => s + (t.stats?.pts ?? 0), 0)
                const totalReb = tournamentStats.reduce((s, t) => s + (t.stats?.reb ?? 0), 0)
                const totalAst = tournamentStats.reduce((s, t) => s + (t.stats?.ast ?? 0), 0)
                const ppg = totalGP > 0 ? (totalPts / totalGP).toFixed(1) : '-'
                const rpg = totalGP > 0 ? (totalReb / totalGP).toFixed(1) : '-'
                const apg = totalGP > 0 ? (totalAst / totalGP).toFixed(1) : '-'
                const age = calcAge(player.birthdate)
                const positions = player.position?.split(',').map(p => p.trim()).filter(Boolean) ?? []
                return (
                  // dark: 이 카드는 테마와 무관하게 항상 어두운 배경이다. 라이트 모드는 전역에서 text-white 를
                  //   어두운색으로 바꿔 두므로(globals.css --color-white), 스코프를 걸지 않으면 휴대폰(라이트)에서
                  //   이름·키·스탯 숫자가 배경에 묻혔다(2026-10-05 신고).
                  <div className="dark space-y-0 rounded-xl overflow-hidden border border-[var(--mm-rule)]">
                    {/* 배너 */}
                    <div className="relative overflow-hidden" style={{ background: 'linear-gradient(135deg, #070E1A 0%, #0D1A2E 100%)', minHeight: '200px' }}>
                      {/* 배경 번호 워터마크 */}
                      <div className="absolute right-4 top-1/2 -translate-y-1/2 font-black text-white/5 select-none leading-none pointer-events-none" style={{ fontSize: '160px' }}>
                        {player.number}
                      </div>

                      <div className="flex items-stretch">
                        {/* 선수 사진 */}
                        <div className="relative w-28 sm:w-44 shrink-0" style={{ minHeight: '200px' }}>
                          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
                          <div
                            className="w-full h-full cursor-pointer group overflow-hidden"
                            onClick={() => !uploading && fileRef.current?.click()}
                          >
                            {player.photo_url
                              // eslint-disable-next-line @next/next/no-img-element
                              ? <img src={player.photo_url} alt={player.name} className="w-full h-full object-cover object-top" loading="lazy" decoding="async" />
                              : <div className="w-full h-full flex items-center justify-center"><span className="text-7xl font-black text-blue-300/30">{player.number}</span></div>
                            }
                            <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity gap-4px">
                              {uploading ? <span className="text-white text-xs">업로드 중...</span> : <><Camera size={20} className="text-white" /><span className="text-white text-xs">사진 변경</span></>}
                            </div>
                          </div>
                          <div className="absolute inset-y-0 right-0 w-10 pointer-events-none" style={{ background: 'linear-gradient(to right, transparent, #070E1A)' }} />
                        </div>

                        {/* 선수 정보 */}
                        <div className="flex-1 min-w-0 px-16px sm:px-24px py-24px z-10 flex flex-col justify-center">
                          <p className="text-xs text-gray-400 uppercase tracking-widest mb-4px">
                            파란날개 &nbsp;|&nbsp; #{player.number}{positions[0] && ` | ${positions[0]}`}
                          </p>
                          <h1 className="text-3xl sm:text-4xl font-black text-white leading-tight tracking-wide mb-16px">
                            {player.name}
                          </h1>
                          <div className="flex flex-wrap gap-8px mb-16px">
                            {positions.map(pos => (
                              <span key={pos} className={`text-xs px-2 py-0.5 rounded font-bold ${POSITION_BADGE_CLASS}`}>{pos}</span>
                            ))}
                            {player.is_pro && <span className="text-xs bg-[var(--mm-yellow)] text-[var(--mm-black)] px-2 py-0.5 rounded font-bold">선출</span>}
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-16px sm:gap-x-24px gap-y-8px border-t border-white/10 pt-16px whitespace-nowrap">
                            {player.height_cm && <div><p className="text-xs text-gray-500 mb-4px">키</p><p className="text-sm font-bold text-white">{player.height_cm}cm</p></div>}
                            {player.weight_kg && <div><p className="text-xs text-gray-500 mb-4px">몸무게</p><p className="text-sm font-bold text-white">{player.weight_kg}kg</p></div>}
                            {age !== null && <div><p className="text-xs text-gray-500 mb-4px">나이</p><p className="text-sm font-bold text-white">만 {age}세</p></div>}
                            {player.birthdate && <div><p className="text-xs text-gray-500 mb-4px">생년월일</p><p className="text-sm font-bold text-white">{player.birthdate.replace(/-/g, '.')}</p></div>}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 주요 스탯 바 */}
                    {totalGP > 0 && (() => {
                      const totalStl = tournamentStats.reduce((s, t) => s + (t.stats?.stl ?? 0), 0)
                      const totalBlk = tournamentStats.reduce((s, t) => s + (t.stats?.blk ?? 0), 0)
                      const slg = totalGP > 0 ? (totalStl / totalGP).toFixed(1) : '-'
                      const bpg = totalGP > 0 ? (totalBlk / totalGP).toFixed(1) : '-'
                      const MEDAL_COLOR: Record<number, string> = { 1: '#facc15', 2: '#d4d4d8', 3: '#c2410c' }
                      function RankBadge({ statKey }: { statKey: string }) {
                        const r = teamRankings[statKey]
                        if (!r || r.rank === 0) return null
                        return (
                          <div className="flex items-center justify-center gap-4px mt-4px">
                            {MEDAL_COLOR[r.rank] && <Medal size={14} style={{ color: MEDAL_COLOR[r.rank] }} aria-hidden="true" />}
                            <span className={`text-xs font-bold ${r.rank === 1 ? 'text-yellow-400' : r.rank === 2 ? 'text-gray-300' : r.rank === 3 ? 'text-amber-600' : 'text-gray-500'}`}>
                              {r.isTie ? `(T)${r.rank}위` : `${r.rank}위`}
                            </span>
                          </div>
                        )
                      }
                      return (
                        <div className="grid grid-cols-3 sm:grid-cols-6 border-t border-gray-800" style={{ background: '#070E1A' }}>
                          {[
                            { label: '경기', value: String(totalGP), key: 'gp' },
                            { label: '득점', value: ppg, key: 'ppg' },
                            { label: '리바', value: rpg, key: 'rpg' },
                            { label: '어시', value: apg, key: 'apg' },
                            { label: '스틸', value: slg, key: 'stl' },
                            { label: '블록', value: bpg, key: 'blk' },
                          ].map(({ label, value, key }, i) => (
                            <div key={label} className={`py-8px text-center ${i > 0 ? 'border-l border-gray-800' : ''}`}>
                              <p className="text-xs text-gray-500 mb-4px whitespace-nowrap">{label}</p>
                              <p className="text-2xl font-black font-mono text-white">{value}</p>
                              <RankBadge statKey={key} />
                            </div>
                          ))}
                        </div>
                      )
                    })()}
                  </div>
                )
              })()}

              {/* 모바일 탭 (md 미만) */}
              <div className="md:hidden -mx-16px sticky top-0 z-20 bg-[var(--mm-panel)]/95 backdrop-blur-sm border-b border-[var(--mm-rule)] flex">
                {([
                  { id: 'careerHigh',  label: '커리어하이' },
                  { id: 'offense',     label: '공격유형' },
                  { id: 'tournaments', label: '대회' },
                ] as const).map(t => (
                  <button key={t.id}
                    onClick={() => setMobileTab(t.id)}
                    className={`flex-1 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                      mobileTab === t.id ? 'border-[var(--mm-yellow)] text-[var(--mm-ink)]' : 'border-transparent text-[var(--mm-muted)]'
                    }`}>
                    {t.label}
                  </button>
                ))}
              </div>

              {/* 커리어 하이 */}
              <div className={`${mobileTab === 'careerHigh' ? 'block' : 'hidden'} md:block`}>
              {(() => {
                type ChGame = {
                  value: number; date: string; opponent: string; round: string | null
                  tournament_name: string; our_score: number; opponent_score: number
                  game_id: string; stats: PlayerBoxScore
                  sub?: string
                }
                const allGames: Array<{ game_id: string; stats: PlayerBoxScore; date: string; opponent: string; round: string | null; tournament_name: string; our_score: number; opponent_score: number }> = []
                for (const t of tournamentStats) {
                  for (const g of t.games) {
                    if (g.stats) allGames.push({ game_id: g.game_id, stats: g.stats, date: g.date, opponent: g.opponent, round: g.round, tournament_name: t.tournament.name, our_score: g.our_score, opponent_score: g.opponent_score })
                  }
                }
                if (allGames.length === 0) return null

                function best(
                  getValue: (s: PlayerBoxScore) => number,
                  tiebreakers: Array<(s: PlayerBoxScore) => number> = [],
                  filter?: (s: PlayerBoxScore) => boolean,
                  getSub?: (s: PlayerBoxScore) => string,
                ): ChGame | null {
                  const pool = filter ? allGames.filter(g => filter(g.stats)) : allGames
                  if (pool.length === 0) return null
                  const top = pool.reduce((b, g) => {
                    const bv = getValue(b.stats), gv = getValue(g.stats)
                    if (gv > bv) return g
                    if (gv < bv) return b
                    for (const tb of tiebreakers) {
                      const btb = tb(b.stats), gtb = tb(g.stats)
                      if (gtb > btb) return g
                      if (gtb < btb) return b
                    }
                    return b
                  })
                  const val = getValue(top.stats)
                  if (val === 0) return null
                  return {
                    value: val,
                    date: top.date, opponent: top.opponent, round: top.round,
                    tournament_name: top.tournament_name,
                    our_score: top.our_score, opponent_score: top.opponent_score,
                    game_id: top.game_id, stats: top.stats,
                    sub: getSub ? getSub(top.stats) : undefined,
                  }
                }

                const highs = {
                  pts:    best(s => s.pts,    [s => s.fg_pct, s => s.fga], undefined,
                               s => s.fga > 0 ? `야투 ${s.fgm}/${s.fga} · ${s.fg_pct.toFixed(1)}%` : ''),
                  reb:    best(s => s.reb,    [], undefined,
                               s => `공격 ${s.oreb} · 수비 ${s.dreb}`),
                  ast:    best(s => s.ast),
                  stl:    best(s => s.stl),
                  blk:    best(s => s.blk),
                  fg_pct: best(s => s.fg_pct, [s => s.fga, s => s.pts], s => s.fga >= 4),
                  fg3m:   best(s => s.fg3m,   [s => s.fg3_pct]),
                  ftm:    best(s => s.ftm,    [s => s.ft_pct], undefined,
                               s => s.fta > 0 ? `자유투 ${s.ftm}/${s.fta} · ${s.ft_pct.toFixed(1)}%` : ''),
                }

                if (Object.values(highs).every(v => v === null)) return null

                const ITEMS: { key: keyof typeof highs; label: string; color: string; fmt?: (v: number) => string }[] = [
                  { key: 'pts',    label: '득점',      color: 'text-[var(--mm-yellow-strong)]' },
                  { key: 'reb',    label: '리바운드',  color: 'text-orange-400' },
                  { key: 'ast',    label: '어시스트',  color: 'text-[var(--mm-yellow-strong)]' },
                  { key: 'stl',    label: '스틸',      color: 'text-green-400' },
                  { key: 'blk',    label: '블록',      color: 'text-indigo-400' },
                  { key: 'fg_pct', label: '야투율',    color: 'text-teal-400', fmt: v => `${v.toFixed(1)}%` },
                  { key: 'fg3m',   label: '3점 성공',  color: 'text-purple-400' },
                  { key: 'ftm',    label: '자유투 성공', color: 'text-pink-400' },
                ]

                return (
                  <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-xl p-16px">
                    <h2 className="text-base font-semibold mb-16px text-[var(--mm-ink)]">커리어 하이</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-16px">
                      {ITEMS.map(({ key, label, color, fmt }) => {
                        const h = highs[key]
                        if (!h) return null
                        const isWin = h.our_score > h.opponent_score
                        const displayVal = fmt ? fmt(h.value) : String(h.value)
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setBoxScoreGame({
                              game_id: h.game_id,
                              date: h.date,
                              opponent: h.opponent,
                              round: h.round,
                              our_score: h.our_score,
                              opponent_score: h.opponent_score,
                              tournament_name: h.tournament_name,
                            })}
                            className="min-w-0 flex flex-col justify-start text-left bg-[var(--mm-panel-alt)]/60 rounded-xl p-16px sm:p-16px border border-[var(--mm-rule)] hover:border-[color:var(--mm-yellow)] hover:bg-[var(--mm-panel-alt)] transition-colors cursor-pointer"
                          >
                            {/* 2026-12-20 사용자 「카드 밖으로 글자가 나간다」 — 이름 한 줄 · 큰 숫자 한 줄로 나눔 */}
                            <p className="text-xs font-bold text-[var(--mm-muted)] whitespace-nowrap">{label}</p>
                            <p className={`mt-4px text-2xl sm:text-3xl font-black font-mono leading-none tabular-nums whitespace-nowrap ${color}`}>{displayVal}</p>
                            {h.sub
                              ? <p className="mt-4px mb-8px text-xs text-[var(--mm-muted)] tabular-nums">{h.sub.split(' · ').map((x, i) => <span key={i} className="block whitespace-nowrap">{x}</span>)}</p>
                              : <div className="h-3" />}
                            <div className="border-t border-[var(--mm-rule)] pt-8px space-y-4px text-xs break-keep">
                              <p className="text-[var(--mm-muted)] tabular-nums whitespace-nowrap">{h.date}</p>
                              <p className="text-[var(--mm-ink)] font-medium">
                                <span className="whitespace-nowrap">vs {h.opponent}</span>
                                {h.round && <> <span className="text-[var(--mm-muted)] whitespace-nowrap">{h.round}</span></>}
                              </p>
                              <p>
                                <span className={`inline-block font-bold px-1.5 py-0.5 rounded tabular-nums whitespace-nowrap ${isWin ? 'bg-emerald-600 text-[#fff]' : 'bg-red-600 text-[#fff]'}`}>
                                  {isWin ? '승' : '패'} {h.our_score}-{h.opponent_score}
                                </span>
                              </p>
                              <p className="text-[var(--mm-muted)]">{tournamentShortParts(h.tournament_name).title}</p>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}
              </div>

              {/* 공격 스타일 */}
              <div className={`${mobileTab === 'offense' ? 'block' : 'hidden'} md:block`}>
              {totalShots > 0 && (
                <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-xl p-16px">
                  <h2 className="text-base font-semibold mb-16px text-[var(--mm-ink)]">공격 스타일</h2>
                  <div className="flex flex-col sm:flex-row items-start gap-24px">
                    <div className="w-full sm:w-56 shrink-0">
                      <ShotStyleChart breakdown={shotBreakdown} total={totalShots} />
                    </div>
                    <div className="hidden sm:block w-px self-stretch bg-[var(--mm-rule)]" />
                    <div className="flex-1 w-full">
                      <p className="text-xs text-[var(--mm-muted)] mb-16px">구역별 야투율</p>
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-[var(--mm-muted)] text-xs border-b border-[var(--mm-rule)]">
                            <th className="text-left pb-2 font-normal">구역</th>
                            <th className="text-right pb-2 font-normal">성공/시도</th>
                            <th className="text-right pb-2 font-normal w-16">성공률</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[...FIELD_SHOT_TYPES]
                            .sort((a, b) => (shotBreakdown[b]?.attempted ?? 0) - (shotBreakdown[a]?.attempted ?? 0))
                            .map(type => {
                            const s = shotBreakdown[type]
                            return (
                              <tr key={type} className="border-b border-[var(--mm-rule)]">
                                <td className="py-2 flex items-center gap-2 text-[var(--mm-ink)]">
                                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: SHOT_COLORS[type] }} />
                                  {s?.label ?? type}
                                </td>
                                <td className="py-2 text-right text-[var(--mm-muted)]">{s?.made ?? 0}/{s?.attempted ?? 0}</td>
                                <td className="py-2 text-right font-bold text-[var(--mm-ink)]">{s?.attempted ? `${s.pct}%` : '-'}</td>
                              </tr>
                            )
                          })}
                          {freeThrow && (
                            <tr className="border-b border-[var(--mm-rule)]">
                              <td className="py-2 flex items-center gap-2 text-[var(--mm-ink)]">
                                <span className="w-2 h-2 rounded-full bg-[var(--mm-muted)] shrink-0" />
                                자유투
                              </td>
                              <td className="py-2 text-right text-[var(--mm-muted)]">{freeThrow.made}/{freeThrow.attempted}</td>
                              <td className="py-2 text-right font-bold text-[var(--mm-ink)]">{freeThrow.attempted ? `${freeThrow.pct}%` : '-'}</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
              </div>

              {/* 쿼터별 득점 (2026-10-05) — 막대 = 경기당 평균, 가장 많이 넣는 쿼터만 노랑. 아래 표에 총득점·비율.
                  연장은 득점이 있을 때만 막대를 그린다(대부분 0 이라 매번 빈 칸이 생긴다). */}
              <div className={`${mobileTab === 'offense' ? 'block' : 'hidden'} md:block`}>
              {quarterPts && (() => {
                const gp = quarterPts.gp ?? 0
                const rows = [
                  { q: 'Q1', pts: quarterPts.q1 }, { q: 'Q2', pts: quarterPts.q2 },
                  { q: 'Q3', pts: quarterPts.q3 }, { q: 'Q4', pts: quarterPts.q4 },
                  ...((quarterPts.ot ?? 0) > 0 ? [{ q: 'OT', pts: quarterPts.ot ?? 0 }] : []),
                ]
                const total = rows.reduce((a, r) => a + r.pts, 0)
                if (total === 0 || gp === 0) return null
                const data = rows.map(r => ({ ...r, avg: Math.round((r.pts / gp) * 10) / 10, share: Math.round((r.pts / total) * 100) }))
                const top = Math.max(...data.map(d => d.avg))
                return (
                  <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-xl p-16px">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-16px mb-16px">
                      <h2 className="text-base font-semibold text-[var(--mm-ink)] whitespace-nowrap">쿼터별 득점</h2>
                      <span className="text-xs text-[var(--mm-muted)] whitespace-nowrap">경기당 평균 · {gp}경기</span>
                    </div>
                    <div className="h-44">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data} margin={{ top: 20, right: 8, left: 8, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--mm-rule)" vertical={false} />
                          <XAxis dataKey="q" tick={{ fill: 'var(--mm-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                          <YAxis hide domain={[0, 'dataMax']} />
                          <Tooltip
                            cursor={{ fill: 'var(--mm-panel-alt)' }}
                            contentStyle={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 8, fontSize: 12 }}
                            labelStyle={{ color: 'var(--mm-ink)' }}
                            formatter={(v) => [`${v}점`, '경기당']}
                          />
                          <Bar dataKey="avg" radius={[6, 6, 0, 0]} maxBarSize={56}>
                            {data.map(d => (
                              <Cell key={d.q} fill={d.avg === top ? 'var(--mm-yellow)' : 'var(--mm-neutral-strong)'} fillOpacity={d.avg === top ? 1 : 0.55} />
                            ))}
                            <LabelList dataKey="avg" position="top" style={{ fill: 'var(--mm-ink)', fontSize: 12, fontWeight: 700 }} />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <table className="w-full text-xs text-center mt-16px tabular-nums">
                      <thead>
                        <tr className="text-[var(--mm-muted)] border-b border-[var(--mm-rule)]">
                          <th className="py-1.5 text-left font-normal">구분</th>
                          {data.map(d => <th key={d.q} className="py-1.5 font-normal">{d.q}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="border-b border-[var(--mm-rule)]/60">
                          <td className="py-1.5 text-left text-[var(--mm-muted)]">총득점</td>
                          {data.map(d => <td key={d.q} className="py-1.5 font-bold text-[var(--mm-ink)]">{d.pts}</td>)}
                        </tr>
                        <tr>
                          <td className="py-1.5 text-left text-[var(--mm-muted)]">비율</td>
                          {data.map(d => <td key={d.q} className={`py-1.5 ${d.avg === top ? 'font-bold text-[var(--mm-yellow-strong)]' : 'text-[var(--mm-ink)]'}`}>{d.share}%</td>)}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )
              })()}
              </div>

              {/* 슛 차트 (코트 위치별 야투율) */}
              <div className={`${mobileTab === 'offense' ? 'block' : 'hidden'} md:block`}>
              {(courtZones.post.a + courtZones.layup.a + courtZones.mid.a + courtZones.three.a) > 0 && (
                <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-xl p-16px">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-16px mb-16px">
                    <h2 className="text-base font-semibold text-[var(--mm-ink)] whitespace-nowrap">슛 차트</h2>
                    <span className="text-xs text-[var(--mm-muted)] whitespace-nowrap">구역별 성공률 · 던진 슛 중 넣은 비율</span>
                  </div>
                  {/* 2026-12-20 사용자 「슛 차트가 작다」 — 폰은 카드 폭을 꽉 채우고(바깥 여백 줄임) PC 는 680 까지 */}
                  <div className="-mx-16px sm:mx-0 flex justify-center">
                    {/* 팀 대시보드이므로 리그가 아니라 우리 팀 평균과 비교한다 */}
                    <HalfCourtShotChart zones={courtZones} size={680} baseline={CLUB_BASELINE} />
                  </div>
                </div>
              )}
              </div>

              {/* 대회별 추이 차트 */}
              <div className={`${mobileTab === 'tournaments' ? 'block' : 'hidden'} md:block`}>
              {(() => {
                // 2026-12-20 사용자 「제목이 한 글자씩 꺾이고 아래 대회 이름이 잘린다」 —
                //   제목 한 줄 · 아래 지표 판 · 가로축은 대회 마지막 경기 「26.11」(대회 이름은 누르면 말풍선)
                const chartData = tournamentStats
                  .filter(t => t.games_played > 0 && t.stats)
                  .map(t => {
                    const last = t.games.reduce((m, g) => (g.date > m ? g.date : m), '')
                    return {
                      last,
                      tick: last ? `${last.slice(2, 4)}.${last.slice(5, 7)}` : String(t.tournament.year).slice(2),
                      full: tournamentShortName(t.tournament.name, t.tournament.year),
                      PPG: t.stats!.pts_avg,
                      RPG: t.stats!.reb_avg,
                      APG: t.stats!.ast_avg,
                      'FG%': t.stats!.fg_pct,
                      '3P%': t.stats!.fg3_pct,
                    }
                  })
                  .sort((x, y) => x.last.localeCompare(y.last))
                if (chartData.length < 2) return null
                const METRIC_COLOR: Record<string, string> = {
                  PPG: '#3b82f6', RPG: '#f97316', APG: '#22c55e', 'FG%': '#eab308', '3P%': '#a855f7'
                }
                const METRIC_TABS = [
                  { key: 'PPG', label: '득점' }, { key: 'RPG', label: '리바' }, { key: 'APG', label: '어시' },
                  { key: 'FG%', label: '야투율' }, { key: '3P%', label: '3점률' },
                ] as const
                const unit = chartMetric === 'FG%' || chartMetric === '3P%' ? '%' : ''
                return (
                  <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-xl p-16px space-y-16px">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-16px">
                      <h2 className="text-base font-semibold text-[var(--mm-ink)] whitespace-nowrap">대회별 추이</h2>
                      <span className="text-xs text-[var(--mm-muted)] whitespace-nowrap">경기당 · 대회 마지막 경기 달</span>
                    </div>
                    <SegBoard
                      ariaLabel="추이 지표"
                      full
                      items={METRIC_TABS.map(m => ({ key: m.key, label: m.label }))}
                      value={chartMetric}
                      onChange={k => setChartMetric(k)}
                    />
                    <ResponsiveContainer width="100%" height={210}>
                      <LineChart data={chartData} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--mm-rule)" vertical={false} />
                        <XAxis
                          dataKey="tick"
                          tick={{ fill: 'var(--mm-muted)', fontSize: 12 }}
                          tickLine={false}
                          axisLine={false}
                          interval="preserveStartEnd"
                          minTickGap={8}
                          padding={{ left: 12, right: 12 }}
                        />
                        <YAxis width={32} tick={{ fill: 'var(--mm-muted)', fontSize: 12 }} tickLine={false} axisLine={false} />
                        <Tooltip
                          contentStyle={{ backgroundColor: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: '8px', fontSize: '12px' }}
                          labelStyle={{ color: 'var(--mm-ink)' }}
                          // eslint-disable-next-line @typescript-eslint/no-explicit-any
                          labelFormatter={(_l: any, p: any) => p?.[0]?.payload?.full ?? ''}
                          formatter={(v) => [`${v}${unit}`, METRIC_TABS.find(m => m.key === chartMetric)?.label ?? '']}
                          itemStyle={{ color: METRIC_COLOR[chartMetric] }}
                        />
                        <Line
                          type="monotone"
                          dataKey={chartMetric}
                          stroke={METRIC_COLOR[chartMetric]}
                          strokeWidth={2.5}
                          dot={{ fill: METRIC_COLOR[chartMetric], r: 4 }}
                          activeDot={{ r: 6 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )
              })()}

              {/* 스플릿 (W/L + 라운드별) */}
              {splits && ((splits.wins?.gp ?? 0) > 0 || (splits.losses?.gp ?? 0) > 0 || splits.byRound.length > 0) && (
                <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-xl p-16px space-y-24px">
                  <h2 className="text-base font-semibold text-[var(--mm-ink)]">스플릿</h2>

                  {/* W/L 비교 */}
                  {(splits.wins || splits.losses) && (
                    <div>
                      <p className="text-xs text-[var(--mm-muted)] uppercase tracking-wider mb-8px font-bold">승 vs 패</p>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm text-center border-collapse">
                          <thead>
                            <tr className="bg-[var(--mm-panel-alt)] text-xs text-[var(--mm-muted)] whitespace-nowrap">
                              <th className="sticky left-0 z-[1] shadow-[1px_0_0_var(--mm-rule)] bg-[var(--mm-panel-alt)] px-3 py-2 text-left">결과</th>
                              <th className="px-3 py-2">경기</th>
                              <th className="px-3 py-2">득점</th>
                              <th className="px-3 py-2">리바</th>
                              <th className="px-3 py-2">어시</th>
                              <th className="px-3 py-2">야투율</th>
                              <th className="px-3 py-2">3점률</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[
                              { label: '승', tone: 'text-green-400', stat: splits.wins },
                              { label: '패', tone: 'text-red-400', stat: splits.losses },
                            ].map(({ label, tone, stat }) => (
                              <tr key={label} className="border-b border-[var(--mm-rule)]/40">
                                <td className={`sticky left-0 z-[1] shadow-[1px_0_0_var(--mm-rule)] bg-[var(--mm-panel)] px-3 py-2 text-left font-bold ${tone}`}>{label}</td>
                                {stat ? (
                                  <>
                                    <td className="px-3 py-2 text-[var(--mm-muted)] text-xs">{stat.gp}</td>
                                    <td className="px-3 py-2 font-bold text-[var(--mm-ink)]">{stat.pts_avg.toFixed(1)}</td>
                                    <td className="px-3 py-2 text-[var(--mm-ink)]">{stat.reb_avg.toFixed(1)}</td>
                                    <td className="px-3 py-2 text-[var(--mm-yellow-strong)]">{stat.ast_avg.toFixed(1)}</td>
                                    <td className="px-3 py-2 text-xs text-[var(--mm-ink)]">{stat.fg_pct > 0 ? `${stat.fg_pct.toFixed(1)}%` : '-'}</td>
                                    <td className="px-3 py-2 text-xs text-[var(--mm-ink)]">{stat.fg3_pct > 0 ? `${stat.fg3_pct.toFixed(1)}%` : '-'}</td>
                                  </>
                                ) : (
                                  <td colSpan={6} className="px-3 py-2 text-[var(--mm-muted)] italic text-xs">기록 없음</td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* 라운드별 */}
                  {splits.byRound.length > 0 && (
                    <div>
                      <p className="text-xs text-[var(--mm-muted)] uppercase tracking-wider mb-8px font-bold">라운드별</p>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm text-center border-collapse">
                          <thead>
                            <tr className="bg-[var(--mm-panel-alt)] text-xs text-[var(--mm-muted)] whitespace-nowrap">
                              <th className="sticky left-0 z-[1] shadow-[1px_0_0_var(--mm-rule)] bg-[var(--mm-panel-alt)] px-3 py-2 text-left">라운드</th>
                              <th className="px-3 py-2">경기</th>
                              <th className="px-3 py-2">득점</th>
                              <th className="px-3 py-2">리바</th>
                              <th className="px-3 py-2">어시</th>
                              <th className="px-3 py-2">야투율</th>
                              <th className="px-3 py-2">3점률</th>
                            </tr>
                          </thead>
                          <tbody>
                            {splits.byRound.map(r => (
                              <tr key={r.name} className="border-b border-[var(--mm-rule)]/40">
                                <td className="sticky left-0 z-[1] shadow-[1px_0_0_var(--mm-rule)] bg-[var(--mm-panel)] px-3 py-2 text-left font-medium text-[var(--mm-ink)] whitespace-nowrap">{r.name}</td>
                                <td className="px-3 py-2 text-[var(--mm-muted)] text-xs">{r.gp}</td>
                                <td className="px-3 py-2 font-bold text-[var(--mm-ink)]">{r.pts_avg.toFixed(1)}</td>
                                <td className="px-3 py-2 text-[var(--mm-ink)]">{r.reb_avg.toFixed(1)}</td>
                                <td className="px-3 py-2 text-[var(--mm-yellow-strong)]">{r.ast_avg.toFixed(1)}</td>
                                <td className="px-3 py-2 text-xs text-[var(--mm-ink)]">{r.fg_pct > 0 ? `${r.fg_pct.toFixed(1)}%` : '-'}</td>
                                <td className="px-3 py-2 text-xs text-[var(--mm-ink)]">{r.fg3_pct > 0 ? `${r.fg3_pct.toFixed(1)}%` : '-'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className="text-xs text-[var(--mm-muted)] mt-8px break-keep">결승에 가까울수록 큰 경기 · 빅게임 기록 가늠</p>
                    </div>
                  )}
                </div>
              )}

              {/* 대회별 성적 */}
              {tournamentStats.length > 0 && (
                <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-xl p-16px">
                  <h2 className="text-base font-semibold mb-16px text-[var(--mm-ink)]">대회별 성적</h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-center border-collapse">
                      <thead>
                        <tr className="bg-[var(--mm-panel-alt)] text-[var(--mm-muted)] text-xs whitespace-nowrap">
                          <th className="sticky left-0 z-[1] shadow-[1px_0_0_var(--mm-rule)] bg-[var(--mm-panel-alt)] px-3 py-2 text-left">대회</th>
                          <th className="px-3 py-2">경기</th>
                          <th className="px-3 py-2">득점</th>
                          <th className="px-3 py-2">리바</th>
                          <th className="px-3 py-2">어시</th>
                          <th className="px-3 py-2">스틸</th>
                          <th className="px-3 py-2">블록</th>
                          <th className="px-3 py-2">턴오버</th>
                          <th className="px-3 py-2">야투율</th>
                          <th className="px-3 py-2">3점률</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tournamentStats.map(({ tournament, games_played, stats, games }) => {
                          const isExpanded = expandedTournament === tournament.id
                          return (
                            <React.Fragment key={tournament.id}>
                              <tr
                                className="border-b border-[var(--mm-rule)] hover:bg-[var(--mm-panel-alt)]/50 cursor-pointer"
                                onClick={() => games_played > 0 ? setExpandedTournament(isExpanded ? null : tournament.id) : undefined}
                              >
                                <td className="sticky left-0 z-[1] shadow-[1px_0_0_var(--mm-rule)] bg-[var(--mm-panel)] px-3 py-2 text-left whitespace-nowrap">
                                  {(() => { const sp = tournamentShortParts(tournament.name, tournament.year); return (
                                    <span className={`block font-medium text-xs ${games_played > 0 ? 'text-[var(--mm-yellow-strong)]' : 'text-[var(--mm-ink)]'}`}>
                                      <span className="block text-[var(--mm-muted)] tabular-nums">{sp.year}</span>
                                      {sp.title}
                                      {games_played > 0 && <span className="ml-4px text-[var(--mm-muted)]">{isExpanded ? '▲' : '▼'}</span>}
                                    </span>
                                  ) })()}
                                </td>
                                {games_played === 0 ? (
                                  <td colSpan={9} className="px-3 py-2 text-[var(--mm-muted)] italic text-xs">미출전</td>
                                ) : stats ? (
                                  <>
                                    <td className="px-3 py-2 text-[var(--mm-muted)] text-xs">{games_played}</td>
                                    <td className="px-3 py-2 font-bold text-[var(--mm-ink)] text-xs">{stats.pts_avg.toFixed(1)}</td>
                                    <td className="px-3 py-2 text-xs text-[var(--mm-ink)]">{stats.reb_avg.toFixed(1)}</td>
                                    <td className="px-3 py-2 text-[var(--mm-yellow-strong)] text-xs">{stats.ast_avg.toFixed(1)}</td>
                                    <td className="px-3 py-2 text-green-400 text-xs">{stats.stl_avg.toFixed(1)}</td>
                                    <td className="px-3 py-2 text-purple-400 text-xs">{stats.blk_avg.toFixed(1)}</td>
                                    <td className="px-3 py-2 text-red-400 text-xs">{stats.tov_avg.toFixed(1)}</td>
                                    <td className="px-3 py-2 text-xs text-[var(--mm-ink)]">{stats.fg_pct > 0 ? `${stats.fg_pct.toFixed(1)}%` : '-'}</td>
                                    <td className="px-3 py-2 text-xs text-[var(--mm-ink)]">{stats.fg3_pct > 0 ? `${stats.fg3_pct.toFixed(1)}%` : '-'}</td>
                                  </>
                                ) : (
                                  <td colSpan={9} className="px-3 py-2 text-[var(--mm-muted)] italic text-xs">기록 없음</td>
                                )}
                              </tr>
                              {isExpanded && games.map((g) => {
                                const isWin = g.our_score > g.opponent_score
                                const s = g.stats
                                return (
                                  <tr key={g.game_id} className="border-b border-[var(--mm-rule)]/40 bg-[var(--mm-panel-alt)]/20 text-xs">
                                    <td className="sticky left-0 z-[1] shadow-[1px_0_0_var(--mm-rule)] bg-[var(--mm-panel-alt)] px-3 py-1.5 pl-5 text-left text-[var(--mm-muted)] whitespace-nowrap">
                                      <span className="block tabular-nums">{g.date}{g.round && <span className="ml-4px">{g.round}</span>}</span>
                                      <span className="block text-[var(--mm-ink)]">vs {g.opponent}</span>
                                    </td>
                                    <td className="px-3 py-1.5 whitespace-nowrap">
                                      <span className={`px-1.5 py-0.5 rounded font-bold tabular-nums ${isWin ? 'bg-emerald-600 text-[#fff]' : 'bg-red-600 text-[#fff]'}`}>
                                        {isWin ? '승' : '패'} {g.our_score}-{g.opponent_score}
                                      </span>
                                    </td>
                                    {s ? (
                                      <>
                                        <td className="px-3 py-1.5 font-bold text-[var(--mm-ink)]">{s.pts}</td>
                                        <td className="px-3 py-1.5 text-[var(--mm-ink)]">{s.reb}</td>
                                        <td className="px-3 py-1.5 text-[var(--mm-yellow-strong)]">{s.ast}</td>
                                        <td className="px-3 py-1.5 text-green-400">{s.stl}</td>
                                        <td className="px-3 py-1.5 text-purple-400">{s.blk}</td>
                                        <td className="px-3 py-1.5 text-red-400">{s.tov}</td>
                                        <td className="px-3 py-1.5 text-[var(--mm-ink)]">{s.fgm}/{s.fga}</td>
                                        <td className="px-3 py-1.5 text-[var(--mm-ink)]">{s.fg3m}/{s.fg3a}</td>
                                      </>
                                    ) : (
                                      <td colSpan={8} className="px-3 py-1.5 text-[var(--mm-muted)] italic">기록 없음</td>
                                    )}
                                  </tr>
                                )
                              })}
                            </React.Fragment>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              </div>

              {/* 최근 5경기 */}
              <div className={`${mobileTab === 'tournaments' ? 'block' : 'hidden'} md:block`}>
              {recentGames.length > 0 && (
                <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-xl p-16px">
                  <h2 className="text-base font-semibold mb-16px text-[var(--mm-ink)]">최근 {recentGames.length}경기</h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-center border-collapse">
                      <thead>
                        <tr className="bg-[var(--mm-panel-alt)] text-[var(--mm-muted)] text-xs whitespace-nowrap">
                          <th className="sticky left-0 z-[1] shadow-[1px_0_0_var(--mm-rule)] bg-[var(--mm-panel-alt)] px-3 py-2 text-left">경기</th>
                          <th className="px-3 py-2">결과</th>
                          <th className="px-3 py-2">득점</th>
                          <th className="px-3 py-2">리바</th>
                          <th className="px-3 py-2">어시</th>
                          <th className="px-3 py-2">야투</th>
                          <th className="px-3 py-2">3점</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentGames.map(g => {
                          const isWin = g.our_score > g.opponent_score
                          const s = g.stats
                          return (
                            <tr key={g.game_id} className="border-b border-[var(--mm-rule)] hover:bg-[var(--mm-panel-alt)]/50">
                              <td className="sticky left-0 z-[1] shadow-[1px_0_0_var(--mm-rule)] bg-[var(--mm-panel)] px-3 py-2 text-left whitespace-nowrap text-xs">
                                <span className="block text-[var(--mm-muted)] tabular-nums">{g.date}{g.round && <span className="ml-4px">{g.round}</span>}</span>
                                <span className="block text-[var(--mm-ink)] font-medium">vs {g.opponent}</span>
                                {g.tournament_name && <span className="block text-[var(--mm-muted)]">{tournamentShortName(g.tournament_name)}</span>}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap">
                                <span className={`text-xs font-bold px-1.5 py-0.5 rounded tabular-nums ${isWin ? 'bg-emerald-600 text-[#fff]' : 'bg-red-600 text-[#fff]'}`}>
                                  {isWin ? '승' : '패'} {g.our_score}-{g.opponent_score}
                                </span>
                              </td>
                              {s ? (
                                <>
                                  <td className="px-3 py-2 font-bold text-[var(--mm-ink)] text-xs">{s.pts}</td>
                                  <td className="px-3 py-2 text-xs text-[var(--mm-ink)]">{s.reb}</td>
                                  <td className="px-3 py-2 text-[var(--mm-yellow-strong)] text-xs">{s.ast}</td>
                                  <td className="px-3 py-2 text-xs text-[var(--mm-ink)]">{s.fgm}/{s.fga}</td>
                                  <td className="px-3 py-2 text-xs text-[var(--mm-ink)]">{s.fg3m}/{s.fg3a}</td>
                                </>
                              ) : (
                                <td colSpan={5} className="px-3 py-2 text-[var(--mm-muted)] italic text-xs">기록 없음</td>
                              )}
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              </div>

              {recentGames.length === 0 && totalShots === 0 && tournamentStats.every(t => t.games_played === 0) && (
                <div className="text-center py-12 text-[var(--mm-muted)]">
                  <p>이 선수의 경기 기록이 없습니다</p>
                  <p className="text-sm mt-4px">경기 기록 탭에서 이벤트를 기록하세요</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {boxScoreGame && (
        <GameBoxScoreModal
          gameInfo={boxScoreGame}
          onClose={() => setBoxScoreGame(null)}
        />
      )}
    </div>
  )
}
