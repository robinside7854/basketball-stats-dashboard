'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useTeam, TEAM_LABELS } from '@/contexts/TeamContext'
import { useOrg } from '@/contexts/OrgContext'
import {
  Flame,
  AlertTriangle,
  Dumbbell,
  Target,
  Snowflake,
  Frown,
  Shield,
  Trophy,
  ChevronRight,
  type LucideIcon,
} from 'lucide-react'
import { SegBoard } from '@/components/league/ui/SegBoard'
import { Basketball } from '@/components/league/BasketballIcons'
import { tournamentShortName, tournamentShortParts } from '@/lib/tournament/shortName'

const GameBoxScoreModal = dynamic(() => import('@/components/GameBoxScoreModal'), { ssr: false })
const PlayerDetailModal = dynamic(() => import('@/components/roster/PlayerDetailModal'), { ssr: false })

interface RecentGame {
  id: string
  date: string
  opponent: string
  our_score: number
  opponent_score: number
  is_complete: boolean
  round?: string
  tournament?: { name: string } | null
}

interface Leader {
  player_id: string
  player_name: string
  player_number: string
  value: number
}

interface GameRecord {
  game_id: string
  date: string
  opponent: string
  round: string | null
  our_score: number
  opponent_score: number
  tournament_name: string | null
  value: number
}

interface GameInfo {
  game_id: string
  date: string
  opponent: string
  our_score: number
  opponent_score: number
  round?: string | null
  tournament_name?: string | null
}

interface TGame {
  id: string; date: string; round: string | null; opponent: string
  our_score: number; opponent_score: number; is_complete: boolean
}
interface YearTournament {
  id: string; name: string; first_date: string; last_date: string
  wins: number; losses: number; placement: string
}
interface LastTournament extends Partial<YearTournament> { id: string; name: string; games: TGame[] }

interface DashboardData {
  recentGames: RecentGame[]
  lastTournament?: LastTournament | null
  yearTournaments?: YearTournament[]
  season?: { year: string; tournaments: number; wins: number; losses: number }
  seasonRecord: { wins: number; losses: number; total: number; incompleteCount: number }
  streak: { count: number; type: 'win' | 'loss' | null }
  leaders: { ppg: Leader | null; rpg: Leader | null; apg: Leader | null; fg3_pct: Leader | null; ts_pct: Leader | null } | null
  teamAvg: { pts_avg: number; opp_avg: number; fg_pct: number; fg3_pct: number; ft_pct: number } | null
  teamRecords: {
    maxScore: GameRecord
    maxOppScore: GameRecord
    minScore: GameRecord | null
    minOppScore: GameRecord | null
    max3pm: GameRecord
    maxTov: GameRecord
    maxMargin: GameRecord | null
  } | null
}

function GameRecordCard({ icon: Icon, title, value, unit, record, onClick }: {
  icon: LucideIcon; title: string; value: number; unit: string; record: GameRecord; onClick: () => void
}) {
  return (
    <div
      className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-xl p-4 cursor-pointer hover:bg-[var(--mm-panel-alt)]"
      onClick={onClick}
    >
      <div className="flex items-center gap-2 mb-2">
        <Icon size={20} className="text-[var(--mm-ink-soft)]" aria-hidden />
        <span className="text-xs text-[var(--mm-muted)]">{title}</span>
      </div>
      <div className="text-2xl font-black font-mono text-[var(--mm-ink)] mb-2">
        {value}<span className="text-xs font-sans font-normal text-[var(--mm-muted)] ml-1">{unit}</span>
      </div>
      <div className="text-xs space-y-0.5 break-keep">
        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-[var(--mm-ink-soft)] whitespace-nowrap">{record.date}</span>
          {record.round && <span className="text-[var(--mm-muted)]">· {record.round}</span>}
        </div>
        <div className="text-[var(--mm-ink-soft)]">vs {record.opponent}</div>
        {record.tournament_name && <div className="text-[var(--mm-muted)] whitespace-nowrap">{tournamentShortParts(record.tournament_name).title}</div>}
        <div className="text-[var(--mm-muted)]">
          {record.our_score} - {record.opponent_score}
        </div>
      </div>
    </div>
  )
}

/** 「11월 28~29일」 · 달이 다르면 「10월 30일~11월 2일」 · 하루면 「11월 28일」 */
function dateSpan(a?: string, b?: string): string {
  if (!a) return ''
  const [, am, ad] = a.split('-').map(Number)
  if (!b || b === a) return `${am}월 ${ad}일`
  const [, bm, bd] = b.split('-').map(Number)
  return am === bm ? `${am}월 ${ad}~${bd}일` : `${am}월 ${ad}일~${bm}월 ${bd}일`
}

function placementText(t: { wins?: number; losses?: number; placement?: string }): string {
  const w = t.wins ?? 0, l = t.losses ?? 0
  if (t.placement === '우승' && l === 0 && w > 0) return `우승 · ${w}전 전승`
  return [t.placement, `${w}승 ${l}패`].filter(Boolean).join(' · ')
}

/** 홈 맨 위 시즌 띠 — 미라클 「2026 SEASON」 띠와 같은 자리 */
function SeasonStrip({ season }: { season: NonNullable<DashboardData['season']> }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[var(--mm-radius-ctl)] bg-[var(--mm-ink)] px-4 py-2.5 text-[#fff]">
      <span className="text-[15px] font-black tracking-[0.06em] whitespace-nowrap">{season.year} SEASON</span>
      <span className="text-[13px] font-bold text-[#A9C4EE] whitespace-nowrap">
        대회 {season.tournaments}개 · {season.wins}승 {season.losses}패
      </span>
    </div>
  )
}

function LastTournamentCard({ t, org, team, onGame }: {
  t: LastTournament; org: string; team: string; onGame: (g: TGame) => void
}) {
  const games = t.games
  const cols = Math.min(Math.max(games.length, 1), 5)
  return (
    <section className="overflow-hidden rounded-xl border border-[var(--mm-rule)] bg-[var(--mm-panel)]">
      <div className="bg-[var(--pnd-wing,var(--mm-ink))] px-4 py-2 text-[12px] font-black tracking-[0.14em] text-[#fff]">LAST TOURNAMENT</div>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          <div className="flex size-13 shrink-0 items-center justify-center rounded-xl bg-[var(--pnd-wing-soft,var(--mm-panel-alt))]">
            <Trophy size={28} className="text-[var(--mm-yellow-strong)]" aria-hidden />
          </div>
          <div className="min-w-0 break-keep">
            <h2 className="text-[15px] font-black leading-snug text-[var(--mm-ink)]">{tournamentShortName(t.name, Number(String(t.last_date ?? '').slice(0, 4)) || null)}</h2>
            <p className="text-[13px] text-[var(--mm-muted)]">
              <span className="whitespace-nowrap">{dateSpan(t.first_date, t.last_date)}</span>
              {(t.wins ?? 0) + (t.losses ?? 0) > 0 && (
                <> · <span className="font-black text-[var(--mm-yellow-strong)] whitespace-nowrap">{placementText(t)}</span></>
              )}
            </p>
          </div>
        </div>
        {games.length > 0 && (
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {games.map((g, i) => {
              const last = i === games.length - 1
              const lost = g.is_complete && g.our_score < g.opponent_score
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onGame(g)}
                  aria-label={`${g.round ?? ''} vs ${g.opponent} ${g.our_score} 대 ${g.opponent_score} 박스스코어`}
                  className={`flex min-h-11 min-w-0 flex-col items-center justify-center rounded-lg px-0.5 py-1.5 ${
                    last ? 'bg-[var(--mm-ink)] text-[#fff]' : 'bg-[var(--mm-panel-alt)] text-[var(--mm-ink)]'}`}
                >
                  <span className={`text-[12px] whitespace-nowrap ${last ? 'text-[#A9C4EE]' : 'text-[var(--mm-muted)]'}`}>
                    {g.round ?? `${Number(g.date.slice(5, 7))}.${Number(g.date.slice(8, 10))}`}
                  </span>
                  <span className="hidden lg:block w-full px-1 text-[12px] leading-tight break-keep">vs {g.opponent}</span>
                  <span className={`text-[14px] font-black whitespace-nowrap ${lost ? (last ? 'text-[#FFB4B4]' : 'text-[var(--mm-negative)]') : ''}`}>
                    {g.is_complete ? `${g.our_score}-${g.opponent_score}` : '기록 전'}
                  </span>
                </button>
              )
            })}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Link href={`/${org}/${team}/boxscore?t=${t.id}`}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--mm-radius-ctl)] bg-[var(--pnd-wing,var(--mm-ink))] text-sm font-bold text-[#fff]">
            박스스코어
          </Link>
          <Link href={`/${org}/${team}/highlights/${t.id}`}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-sm font-bold text-[var(--mm-ink)]">
            하이라이트
          </Link>
        </div>
      </div>
    </section>
  )
}

/** PC 왼쪽 아래 — 올해 대회마다 한 줄(이름 · 달 · 성적 · 전적) */
function YearTournaments({ year, list, org, team }: { year: string; list: YearTournament[]; org: string; team: string }) {
  if (list.length < 2) return null
  return (
    <section className="rounded-xl border border-[var(--mm-rule)] bg-[var(--mm-panel)] p-4">
      <h2 className="mb-1 text-base font-black text-[var(--mm-ink)]">{year} 대회 기록</h2>
      <ul>
        {list.map(t => (
          <li key={t.id} className="border-t border-[var(--mm-rule)] first:border-t-0">
            <Link href={`/${org}/${team}/boxscore?t=${t.id}`}
              className="flex min-h-11 items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                <span className="block font-bold text-[var(--mm-ink)] break-keep sm:flex-1 sm:min-w-0">{tournamentShortName(t.name, Number(String(t.last_date ?? '').slice(0, 4)) || null)}</span>
                <span className="mt-0.5 flex items-center gap-2 text-[13px] sm:mt-0 sm:gap-3 sm:text-sm">
                  <span className="text-[var(--mm-muted)] whitespace-nowrap sm:w-9 sm:text-right">{Number(t.last_date.slice(5, 7))}월</span>
                  {t.wins + t.losses === 0 ? (
                    <span className="text-[var(--mm-muted)] whitespace-nowrap sm:w-[9.5rem] sm:text-right">기록 전</span>
                  ) : (
                    <>
                      <span className={`font-black whitespace-nowrap sm:w-[5rem] sm:text-right ${t.placement === '우승' ? 'text-[var(--mm-yellow-strong)]' : 'text-[var(--mm-ink-soft)]'}`}>
                        {t.placement || '—'}
                      </span>
                      <span className="text-[var(--mm-ink-soft)] whitespace-nowrap sm:w-[4rem] sm:text-right">{t.wins}승 {t.losses}패</span>
                    </>
                  )}
                </span>
              </span>
              <ChevronRight size={16} className="shrink-0 text-[var(--mm-muted)]" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

type LeaderKey = 'pts' | 'reb' | 'ast' | 'stl' | 'blk' | 'fg3m'
const LEADER_TABS: { key: LeaderKey; label: string }[] = [
  { key: 'pts', label: '득점' }, { key: 'reb', label: '리바' }, { key: 'ast', label: '어시' },
  { key: 'stl', label: '스틸' }, { key: 'blk', label: '블록' }, { key: 'fg3m', label: '3점' },
]
interface SeasonRow {
  player_id: string; player_name: string; player_number: string; photo_url?: string | null
  games_played: number; pts: number; reb: number; ast: number; stl: number; blk: number; fg3m: number
}
const MEDAL = ['#E9C54A', '#C9CED6', '#D8A57A']

/** 대회 리더 — 그 대회 경기당 기록, 부문은 맞붙은 판(득점·리바·어시·스틸·블록·3점) */
function TournamentLeaders({ tournamentId, org, team, onPlayer }: {
  tournamentId: string; org: string; team: string; onPlayer: (id: string) => void
}) {
  const [got, setGot] = useState<{ key: string; rows: SeasonRow[] } | null>(null)
  const [stat, setStat] = useState<LeaderKey>('pts')
  const key = `${org}/${team}/${tournamentId}`
  const rows = got?.key === key ? got.rows : null
  useEffect(() => {
    let alive = true
    fetch(`/api/stats/season?tournamentId=${tournamentId}&team=${team}&org=${org}`)
      .then(r => r.json()).then(d => { if (alive) setGot({ key, rows: Array.isArray(d.players) ? d.players : [] }) })
      .catch(() => { if (alive) setGot({ key, rows: [] }) })
    return () => { alive = false }
  }, [key, tournamentId, org, team])

  const ranked = (rows ?? [])
    .filter(r => r.games_played > 0)
    .map(r => ({ r, v: Math.round((r[stat] / r.games_played) * 10) / 10 }))
    .filter(x => x.v > 0)
    .sort((a, b) => b.v - a.v || b.r.games_played - a.r.games_played)
    .slice(0, 5)

  return (
    <section className="flex flex-col gap-2.5 rounded-xl border border-[var(--mm-rule)] bg-[var(--mm-panel)] p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-black text-[var(--mm-ink)]">대회 리더</h2>
        <span className="text-[12px] text-[var(--mm-muted)] whitespace-nowrap">경기당</span>
      </div>
      <SegBoard items={LEADER_TABS} value={stat} onChange={setStat} ariaLabel="대회 리더 부문" full />
      {rows === null ? (
        <div className="h-36 rounded-lg mm-shimmer bg-[var(--mm-panel-alt)]" aria-label="불러오는 중" />
      ) : ranked.length === 0 ? (
        <p className="py-6 text-center text-sm text-[var(--mm-muted)]">기록 없음</p>
      ) : (
        <ol>
          {ranked.map(({ r, v }, i) => (
            <li key={r.player_id} className={`border-t border-[#E6EEF8] ${i >= 3 ? 'hidden lg:block' : ''}`}>
              <button type="button" onClick={() => onPlayer(r.player_id)}
                className="flex w-full min-h-11 items-center gap-2.5 py-1.5 text-left">
                <span className="flex size-6.5 shrink-0 items-center justify-center rounded-full text-[13px] font-black text-[var(--mm-ink)]"
                  style={{ background: MEDAL[i] ?? 'transparent' }}>{i + 1}</span>
                {r.photo_url
                  ? <img src={r.photo_url} alt="" className="size-8 shrink-0 rounded-full object-cover" />
                  : <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--pnd-wing-soft,var(--mm-panel-alt))] text-[12px] font-bold text-[var(--mm-yellow-strong)]">{r.player_name.slice(0, 1)}</span>}
                <span className="min-w-0 flex-1 text-[15px] font-bold text-[var(--mm-ink)] break-keep">
                  <span className="pnd-name whitespace-nowrap">{r.player_name}</span>{' '}
                  <span className="text-[12px] font-medium text-[var(--mm-muted)] whitespace-nowrap">#{r.player_number} · {r.games_played}경기</span>
                </span>
                <span className="shrink-0 text-lg font-black text-[var(--mm-ink)] tabular-nums">{v.toFixed(1)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export default function TeamHomePage() {
  const team = useTeam()
  const org = useOrg()
  const [data, setData] = useState<DashboardData | null>(null)
  const [gameModal, setGameModal] = useState<GameInfo | null>(null)
  const [playerModal, setPlayerModal] = useState<string | null>(null)

  useEffect(() => {
    fetch(`/api/dashboard?team=${team}`).then(r => r.json()).then(setData)
  }, [team])

  if (!data) {
    return (
      <div className="flex items-center justify-center py-32 text-[var(--mm-muted)]">
        <div className="text-center">
          <Basketball size={40} className="mx-auto mb-4 text-[var(--mm-muted)]" />
          <p>로딩 중...</p>
        </div>
      </div>
    )
  }

  const { seasonRecord, streak, teamRecords, lastTournament, yearTournaments, season } = data
  const incompleteCount = seasonRecord.incompleteCount ?? 0
  const hasData = seasonRecord.total > 0 || incompleteCount > 0
  const openGame = (g: TGame) => setGameModal({
    game_id: g.id, date: g.date, opponent: g.opponent, our_score: g.our_score,
    opponent_score: g.opponent_score, round: g.round, tournament_name: lastTournament?.name ?? null,
  })

  return (
    <div className="space-y-3 lg:space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mm-page-title text-[var(--mm-ink)]">{TEAM_LABELS[team]} 홈</h1>
        {streak?.type && streak.count > 0 && (
          <span className={`inline-flex items-center gap-1 text-sm font-bold px-3 py-1 rounded-full border whitespace-nowrap ${
            streak.type === 'win'
              ? 'bg-[rgba(16,185,129,0.12)] text-[var(--mm-positive)] border-[#10B981]/50'
              : 'bg-[rgba(220,38,38,0.12)] text-[var(--mm-negative)] border-[#EF4444]/50'
          }`}>
            {streak.count}연{streak.type === 'win' ? '승' : '패'}
            {streak.type === 'win' ? <Flame size={14} aria-hidden /> : <Frown size={14} aria-hidden />}
          </span>
        )}
      </div>

      {!hasData && (
        <div className="text-center py-24 text-[var(--mm-muted)]">
          <Basketball size={48} className="mx-auto mb-4 text-[var(--mm-muted)]" />
          <p className="text-lg font-medium mb-2">아직 경기 기록이 없습니다</p>
          <p className="text-sm">대회 관리에서 대회와 경기를 추가하고 기록을 시작하세요</p>
        </div>
      )}

      {hasData && (
        <>
          <div className="grid gap-3 lg:gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
            <div className="space-y-3 lg:space-y-4 min-w-0">
              {season && <SeasonStrip season={season} />}

              {/* 미완료 경기 알림 */}
              {incompleteCount > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--mm-yellow-soft)] border border-[color:var(--mm-yellow)]/40 rounded-xl px-4 py-3 break-keep">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AlertTriangle size={20} className="shrink-0 text-[var(--mm-yellow-strong)]" aria-hidden />
                    <div>
                      <p className="text-sm font-semibold text-[var(--mm-yellow-strong)]">
                        기록 미완료 <span className="whitespace-nowrap">{incompleteCount}경기</span>
                      </p>
                      <p className="text-xs text-[var(--mm-yellow-strong)] mt-0.5">
                        승패·승률은 기록 끝난 <span className="whitespace-nowrap">{seasonRecord.total}경기</span>만 반영.
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`/${org}/${team}/record`}
                    className="shrink-0 self-end sm:self-auto text-xs font-bold bg-[var(--pnd-wing,var(--mm-yellow))] hover:brightness-110 text-[#fff] px-3 min-h-11 inline-flex items-center gap-1 rounded-[var(--mm-radius-ctl)] transition-colors whitespace-nowrap"
                  >
                    기록하러 가기 <ChevronRight size={14} aria-hidden />
                  </Link>
                </div>
              )}

              {lastTournament && (
                <LastTournamentCard t={lastTournament} org={org} team={team} onGame={openGame} />
              )}

              <div className="hidden lg:block">
                {season && yearTournaments && (
                  <YearTournaments year={season.year} list={yearTournaments} org={org} team={team} />
                )}
              </div>
            </div>

            <div className="space-y-3 lg:space-y-4 min-w-0">
              {lastTournament && (
                <TournamentLeaders tournamentId={lastTournament.id} org={org} team={team} onPlayer={setPlayerModal} />
              )}
              <div className="lg:hidden">
                {season && yearTournaments && (
                  <YearTournaments year={season.year} list={yearTournaments} org={org} team={team} />
                )}
              </div>
            </div>
          </div>

          {/* 팀 기록 */}
          {teamRecords && (
            <div>
              <h2 className="text-lg font-black mb-3 text-[var(--mm-ink)]">팀 기록</h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <GameRecordCard
                  icon={Flame} title="최다 득점 경기"
                  value={teamRecords.maxScore.value} unit="점"
                  record={teamRecords.maxScore}
                  onClick={() => setGameModal(teamRecords.maxScore)}
                />
                {teamRecords.minScore && (
                  <GameRecordCard
                    icon={Snowflake} title="최저 득점 경기"
                    value={teamRecords.minScore.value} unit="점"
                    record={teamRecords.minScore}
                    onClick={() => setGameModal(teamRecords.minScore!)}
                  />
                )}
                <GameRecordCard
                  icon={Frown} title="최다 실점 경기"
                  value={teamRecords.maxOppScore.value} unit="점"
                  record={teamRecords.maxOppScore}
                  onClick={() => setGameModal(teamRecords.maxOppScore)}
                />
                {teamRecords.minOppScore && (
                  <GameRecordCard
                    icon={Shield} title="최저 실점 경기"
                    value={teamRecords.minOppScore.value} unit="점"
                    record={teamRecords.minOppScore}
                    onClick={() => setGameModal(teamRecords.minOppScore!)}
                  />
                )}
                <GameRecordCard
                  icon={Target} title="3점슛 최다 경기"
                  value={teamRecords.max3pm.value} unit="개"
                  record={teamRecords.max3pm}
                  onClick={() => setGameModal(teamRecords.max3pm)}
                />
                <GameRecordCard
                  icon={AlertTriangle} title="턴오버 최다 경기"
                  value={teamRecords.maxTov.value} unit="개"
                  record={teamRecords.maxTov}
                  onClick={() => setGameModal(teamRecords.maxTov)}
                />
                {teamRecords.maxMargin && (
                  <GameRecordCard
                    icon={Dumbbell} title="최대 점수차 승리"
                    value={teamRecords.maxMargin.value} unit="점차"
                    record={teamRecords.maxMargin}
                    onClick={() => setGameModal(teamRecords.maxMargin!)}
                  />
                )}
              </div>
            </div>
          )}
        </>
      )}

      {gameModal && (
        <GameBoxScoreModal
          gameInfo={gameModal}
          onClose={() => setGameModal(null)}
          onPlayerClick={(playerId) => {
            setGameModal(null)
            setPlayerModal(playerId)
          }}
        />
      )}

      {playerModal && (
        <PlayerDetailModal
          playerId={playerModal}
          onClose={() => setPlayerModal(null)}
        />
      )}
    </div>
  )
}
