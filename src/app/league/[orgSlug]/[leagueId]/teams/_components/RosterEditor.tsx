'use client'
// 옛 /roster(선수 명단) 화면의 운영자 편집 부분을 그대로 옮긴 컴포넌트(2026-09-28, 스탯 탭 4→2 정리).
// 2026-12-19 운영진: 명단 탭 아래 운영진 칸 — 「편집」 단추 없이 접힌 줄 두 개(달별 정규 멤버 · 게스트 관리)로 늘 보인다.
//   선수 정보 고치기·삭제는 위 명단 카드를 눌러 연 선수 카드에서 한다.
import { useClub } from '@/contexts/ClubContext'
import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'

const PlayerQuickViewModal = dynamic(() => import('@/components/league/PlayerQuickViewModal'), { ssr: false })
import MonthlyRosterPanel from './MonthlyRosterPanel'
import GuestManagePanel, { isPlaceholderGuestName } from './GuestManagePanel'
import RosterFoldRow from './RosterFoldRow'
import type { LeaguePlayer, LeagueTeam, Quarter } from '@/types/league'
import type { Team } from '../_types'

type LeaderMap = Record<string, Record<string, string | null>>

export default function RosterEditor({ leagueId, teams: initialTeams, quarters: initialQuarters }: {
  leagueId: string
  quarterId: string
  teams: Team[]
  quarters: Quarter[]
}) {
  // 이 컴포넌트는 팀 페이지가 isEditMode 일 때만 렌더한다 — 아래 isEditMode 분기는 옮기기 전 그대로 둔다.
  const { isEditMode, leagueHeaders } = useLeagueEditMode()
  const clubFeatures = useClub().features

  const [players, setPlayers] = useState<LeaguePlayer[]>([])
  const [teams, setTeams] = useState<Team[]>(initialTeams)
  const [quarters, setQuarters] = useState<Quarter[]>(initialQuarters)
  const [leaderMap, setLeaderMap] = useState<LeaderMap>({})
  // (quarter_id → team_id → {name, color}) 분기별 팀명/색상 override 룩업
  const [teamOverrides, setTeamOverrides] = useState<Record<string, Record<string, { name: string | null; color: string | null }>>>({})

  // 게스트 이름을 누르면 여는 선수 카드(고치기·삭제)
  const [selectedPlayer, setSelectedPlayer] = useState<LeaguePlayer | null>(null)

  async function load() {
    const [pRes, tRes, qRes] = await Promise.all([
      // 명단 화면 = "지금 팀에 있는 선수" 를 보여주는 화면 → 탈퇴 회원(is_active=false) 제외.
      // 그 선수의 과거 기록은 스탯·하이라이트 화면에서 그대로 남는다(의도적 분리).
      fetch(`/api/leagues/${leagueId}/players?activeOnly=1`),
      fetch(`/api/leagues/${leagueId}/teams`),
      fetch(`/api/leagues/${leagueId}/quarters`),
    ])

    const playersData: LeaguePlayer[] = pRes.ok ? await pRes.json() : []
    const teamsData: LeagueTeam[] = tRes.ok ? (await tRes.json()).map((t: LeagueTeam & { players?: unknown[] }) => {
      const { players: _, ...rest } = t as LeagueTeam & { players?: unknown[] }
      void _
      return rest
    }) : []
    const quartersData: Quarter[] = qRes.ok ? await qRes.json() : []

    setPlayers(playersData)
    setTeams(teamsData)
    setQuarters(quartersData)

  }

  // 팀장·분기 팀 이름 — 달별 칸을 펼칠 때만 읽는다(평소 명단 화면이 무거워지지 않게, 2026-12-19)
  async function loadMonthExtras(quartersData: Quarter[]) {
    if (quartersData.length > 0) {
      const results = await Promise.all(quartersData.map(q => fetch(`/api/leagues/${leagueId}/quarters/${q.id}/leaders`)))
      const newLeader: LeaderMap = {}
      for (let i = 0; i < quartersData.length; i++) {
        const q = quartersData[i]
        const lRes = results[i]
        newLeader[q.id] = {}
        if (lRes.ok) {
          const rows = await lRes.json() as Array<{ team_id: string; leader_player_id: string | null }>
          for (const r of rows) newLeader[q.id][r.team_id] = r.leader_player_id
        }
      }
      setLeaderMap(newLeader)
    }
    fetch(`/api/leagues/${leagueId}/team-overrides`)
      .then(r => r.ok ? r.json() : [])
      .then((rows: { quarter_id: string; team_id: string; name: string | null; color: string | null }[]) => {
        const map: Record<string, Record<string, { name: string | null; color: string | null }>> = {}
        for (const r of rows) {
          (map[r.quarter_id] ||= {})[r.team_id] = { name: r.name, color: r.color }
        }
        setTeamOverrides(map)
      })
      .catch(() => null)
  }

  useEffect(() => { load() }, [leagueId])

  // 접힌 줄 두 개(2026-12-19 운영진 — 편집 단추를 없애고 명단 아래를 짧게)
  const [monthOpen, setMonthOpen] = useState(false)
  const [guestOpen, setGuestOpen] = useState(false)
  const [extrasLoaded, setExtrasLoaded] = useState(false)
  useEffect(() => {
    if (!monthOpen || extrasLoaded || quarters.length === 0) return
    setExtrasLoaded(true)
    void loadMonthExtras(quarters)
  }, [monthOpen, extrasLoaded, quarters])

  async function toggleLeader(quarterId: string, teamId: string, playerId: string) {
    const current = leaderMap[quarterId]?.[teamId]
    const newLeader = current === playerId ? null : playerId
    const res = await fetch(`/api/leagues/${leagueId}/quarters/${quarterId}/leaders`, {
      method: 'PUT',
      headers: leagueHeaders,
      body: JSON.stringify({ team_id: teamId, leader_player_id: newLeader }),
    })
    if (res.ok) {
      setLeaderMap(prev => ({
        ...prev,
        [quarterId]: { ...(prev[quarterId] ?? {}), [teamId]: newLeader },
      }))
    } else {
      toast.error('리더 변경 실패')
    }
  }

  // 게스트 — 위 명단(roster-cards)에 안 나오므로 이름만 따로 보인다
  const isPlayerGuest = (p: LeaguePlayer) => Boolean(p.is_guest) || p.name.includes('게스트')
  const guestPlayers = players.filter(isPlayerGuest).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  // 게스트 관리(2026-12-19 운영진) = 이름 있는 게스트만 · 「…게스트」 기록용 이름은 아래 접힌 칩으로
  const namedGuests = guestPlayers.filter(p => !isPlaceholderGuestName(p.name))
  const placeholderGuests = guestPlayers.filter(p => isPlaceholderGuestName(p.name))

  return (
    <div className="space-y-8px">
      {/* 달별 정규 멤버 — 분기 소속 위에 「이 달만」 덮어쓰기(120) */}
      {isEditMode && clubFeatures.monthly_roster && (
        <MonthlyRosterPanel
          open={monthOpen}
          onToggle={() => { if (!monthOpen) track('roster_click', { what: 'month_open' }); setMonthOpen(v => !v) }}
          leaders={leaderMap}
          onToggleLeader={toggleLeader}
          leagueId={leagueId}
          quarters={quarters}
          teams={teams}
          teamOverrides={teamOverrides}
          headers={leagueHeaders}
        />
      )}

      {/* 게스트 관리 — 이름 있는 게스트(기록·팀원 등록) + 기록용 이름(「…게스트」)은 이름 칩만. 위 명단에 게스트가 안 나와서 여기서 카드를 연다 */}
      {isEditMode && guestPlayers.length > 0 && (
        <RosterFoldRow title="게스트 관리" open={guestOpen} onToggle={() => { if (!guestOpen) track('roster_click', { what: 'guest_open' }); setGuestOpen(v => !v) }}
          sub={`이름 있는 게스트 ${namedGuests.length}명 · 기록용 ${placeholderGuests.length}명`}>
          <div className="space-y-16px">
            {namedGuests.length > 0 && (
              <GuestManagePanel leagueId={leagueId} guests={namedGuests} quarters={quarters} headers={leagueHeaders}
                onOpen={setSelectedPlayer} onChanged={() => load()} />
            )}
            {placeholderGuests.length > 0 && (
              <div className="space-y-8px">
                <p className="text-xs font-bold text-[var(--mm-muted)] whitespace-nowrap">기록용 게스트 · 눌러서 고치기·삭제</p>
                <div className="flex flex-wrap gap-8px">
                  {placeholderGuests.map(p => (
                    <button key={p.id} type="button" onClick={() => setSelectedPlayer(p)}
                      className="inline-flex items-center px-3 min-h-11 rounded-[var(--mm-radius-chip)] text-sm font-bold whitespace-nowrap border border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-[var(--mm-ink)] cursor-pointer">
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </RosterFoldRow>
      )}
      {/* 수정 3: 선수 상세 모달 */}
      {selectedPlayer && (
        <PlayerQuickViewModal
          leagueId={leagueId}
          playerId={selectedPlayer.id}
          playerName={selectedPlayer.name}
          isEditMode={isEditMode}
          leagueHeaders={leagueHeaders}
          onSaved={() => load()}
          onDeleted={() => { setSelectedPlayer(null); load() }}
          onClose={() => setSelectedPlayer(null)}
        />
      )}

    </div>
  )
}