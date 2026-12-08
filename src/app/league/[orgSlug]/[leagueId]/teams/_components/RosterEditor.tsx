'use client'
// 옛 /roster(선수 명단) 화면의 운영자 편집 부분을 그대로 옮긴 컴포넌트(2026-09-28, 스탯 탭 4→2 정리).
// 팀 페이지 헤더의 「명단 편집」(?edit=1)으로만 열린다 — 읽기 전용 명단은 팀 페이지의
// 팀별 선수·게스트 섹션이 맡으므로 여기에는 운영진용 화면만 남았다.
import { useClub } from '@/contexts/ClubContext'
import { useState, useEffect, useRef } from 'react'
import dynamic from 'next/dynamic'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { Plus, Loader2, Download, Upload, ChevronDown } from 'lucide-react'

const PlayerQuickViewModal = dynamic(() => import('@/components/league/PlayerQuickViewModal'), { ssr: false })
import MonthlyRosterPanel from './MonthlyRosterPanel'
import type { LeaguePlayer, LeagueTeam, Quarter } from '@/types/league'
import type { Team } from '../_types'
import { POSITION_GROUPS, positionGroupOf, type PositionGroupCode } from '@/lib/league/positionGroup'

type LeaderMap = Record<string, Record<string, string | null>>

/** 엑셀 등에서 들어온 포지션 → 'G'|'F'|'C'. 모르는 값은 원문 그대로(빈 값은 null) */
function normalizeImportedPosition(raw: string): string | null {
  const t = raw.trim()
  if (!t) return null
  return positionGroupOf(t) ?? t
}

// ── 수정 1: BirthDateInput — 년도 텍스트 입력으로 변경 ──────────────────────
function BirthDateInput({ value, onChange, className }: {
  value: string
  onChange: (v: string) => void
  className?: string
}) {
  // rawYear: 로컬 년도 raw 문자열 (4자리 완성 전에도 표시)
  const parts = value ? value.split('-') : ['', '', '']
  const storedY = parts[0] ?? ''
  const m = parts[1] ?? ''
  const d = parts[2] ?? ''

  const [rawYear, setRawYear] = useState(storedY)

  // value prop이 외부에서 변경될 때 rawYear 동기화
  useEffect(() => {
    const p = value ? value.split('-') : ['', '', '']
    setRawYear(p[0] ?? '')
  }, [value])

  function buildDate(y: string, mm: string, dd: string): string {
    // 4자리 완성 시에만 YYYY-MM-DD 조합
    if (y.length === 4 && /^\d{4}$/.test(y)) {
      const mmPad = mm.padStart(2, '0').slice(0, 2)
      const ddPad = dd.padStart(2, '0').slice(0, 2)
      return `${y}-${mmPad}-${ddPad}`
    }
    return ''
  }

  function handleYearChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 4)
    setRawYear(raw)
    if (raw.length === 4) {
      const result = buildDate(raw, m, d)
      if (result) onChange(result)
      else if (!m && !d) onChange('')
    } else {
      // 미완성이면 날짜 저장 안 함 — 단 기존 m/d 보존 위해 빈 날짜 전달
      onChange('')
    }
  }

  function handleMonthChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = String(e.target.value).padStart(2, '0').slice(0, 2)
    if (rawYear.length === 4) {
      const result = buildDate(rawYear, val, d)
      if (result) onChange(result)
    }
  }

  function handleDayChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = String(e.target.value).padStart(2, '0').slice(0, 2)
    if (rawYear.length === 4) {
      const result = buildDate(rawYear, m, val)
      if (result) onChange(result)
    }
  }

  const base = `bg-[var(--mm-panel-alt)] border border-[var(--mm-rule)] text-[var(--mm-ink)] text-center focus:outline-none focus:border-[var(--mm-yellow-strong)] ${className ?? ''}`
  return (
    <div className="flex items-center gap-1">
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        placeholder="년도"
        maxLength={4}
        value={rawYear}
        onChange={handleYearChange}
        className={`${base} w-16 px-1 py-1.5 text-xs`}
      />
      <span className="text-[var(--mm-muted)] text-xs">/</span>
      <input
        type="number" placeholder="월" min={1} max={12}
        value={Number(m) || ''}
        onChange={handleMonthChange}
        className={`${base} w-12 px-1 py-1.5 text-xs`}
      />
      <span className="text-[var(--mm-muted)] text-xs">/</span>
      <input
        type="number" placeholder="일" min={1} max={31}
        value={Number(d) || ''}
        onChange={handleDayChange}
        className={`${base} w-12 px-1 py-1.5 text-xs`}
      />
    </div>
  )
}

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

  // Add form
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ name: '', position: null as PositionGroupCode | null, birth_date: '' })

  // Bulk
  const [bulkUploading, setBulkUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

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

    if (quartersData.length > 0) {
      // 팀장(분기 단위) — 달별 정규 멤버 칸의 왕관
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

    // 분기별 팀명/색상 override 룩업 — 각 셀 표시에 사용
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

  async function addPlayer() {
    if (!form.name.trim()) { toast.error('이름을 입력하세요'); return }
    setSaving(true)
    const res = await fetch(`/api/leagues/${leagueId}/players`, {
      method: 'POST',
      headers: leagueHeaders,
      body: JSON.stringify({
        name: form.name.trim(),
        position: form.position,
        birth_date: form.birth_date || null,
      }),
    })
    if (res.ok) {
      const newPlayer = await res.json()
      // 모든 분기에 비정규로 자동 등록
      if (newPlayer?.id && quarters.length > 0) {
        await Promise.all(quarters.map(q =>
          fetch(`/api/leagues/${leagueId}/quarters/${q.id}/players`, {
            method: 'PATCH',
            headers: leagueHeaders,
            body: JSON.stringify({ league_player_id: newPlayer.id, team_id: null, is_regular: false }),
          })
        ))
      }
      toast.success('선수 추가 완료 (비정규 등록)')
      setForm({ name: '', position: null, birth_date: '' })
      setShowForm(false)
      load()
    } else {
      const d = await res.json()
      toast.error(d.error ?? '추가 실패')
    }
    setSaving(false)
  }

  async function downloadTemplate() {
    const xlsx = await import('xlsx')
    const ws = xlsx.utils.aoa_to_sheet([
      ['이름', '포지션', '생년월일'],
      ['홍길동', 'G', '1995-03-15'],
      ['김철수', 'F', '1998-07-22'],
    ])
    ws['!cols'] = [{ wch: 12 }, { wch: 10 }, { wch: 14 }]
    const wb = xlsx.utils.book_new()
    xlsx.utils.book_append_sheet(wb, ws, '선수명단')
    xlsx.writeFile(wb, '선수명단_템플릿.xlsx')
  }

  async function handleBulkUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    setBulkUploading(true)
    try {
      const xlsx = await import('xlsx')
      const buf = await file.arrayBuffer()
      const wb = xlsx.read(buf)
      const ws = wb.Sheets[wb.SheetNames[0]]
      const rows = xlsx.utils.sheet_to_json<Record<string, string | number>>(ws, { defval: '' })

      const uploadPlayers = rows
        .filter(r => String(r['이름'] ?? '').trim())
        .map(r => ({
          name: String(r['이름']).trim(),
          position: normalizeImportedPosition(String(r['포지션'] ?? '')),
          birth_date: String(r['생년월일'] ?? '').trim() || null,
          number: null as number | null,
        }))

      if (uploadPlayers.length === 0) { toast.error('유효한 선수 데이터가 없습니다'); setBulkUploading(false); return }

      const res = await fetch(`/api/leagues/${leagueId}/players/bulk`, {
        method: 'POST',
        headers: leagueHeaders,
        body: JSON.stringify({ players: uploadPlayers }),
      })
      const data = await res.json()
      if (res.ok) {
        toast.success(`${data.inserted}명 등록 완료`)
        load()
      } else {
        toast.error(data.error ?? '등록 실패')
      }
    } catch {
      toast.error('파일 처리 중 오류가 발생했습니다')
    }
    setBulkUploading(false)
  }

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

  return (
    <div className="space-y-4 lg:space-y-5">
      {/* 헤더 */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="font-black text-[22px] leading-none text-[var(--mm-ink)] tracking-tight">선수 명단 편집</h3>
          <p className="text-[var(--mm-muted)] text-sm lg:text-base mt-1 font-medium">{players.length}명 등록</p>
        </div>
        {isEditMode ? (
          <div className="mm-seg gap-2">
            <button
              onClick={downloadTemplate}
              className="flex items-center gap-1.5 text-sm px-3 min-h-11 rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] text-[var(--mm-ink-soft)] hover:text-[var(--mm-ink)] hover:border-[var(--mm-ink-soft)] transition-colors duration-200 cursor-pointer font-bold whitespace-nowrap"
              title="엑셀 템플릿 다운로드"
            >
              <Download size={14} />템플릿
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={bulkUploading}
              className="flex items-center gap-1.5 text-sm px-3 min-h-11 rounded-[var(--mm-radius-ctl)] border border-[var(--mm-rule)] text-[var(--mm-ink-soft)] hover:text-[var(--mm-ink)] hover:border-[var(--mm-ink-soft)] transition-colors duration-200 cursor-pointer disabled:opacity-40 font-bold whitespace-nowrap"
              title="엑셀 파일로 대량 등록"
            >
              {bulkUploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}대량 등록
            </button>
            <input ref={fileInputRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleBulkUpload} />
            <button
              onClick={() => setShowForm(v => !v)}
              className="mm-press inline-flex items-center gap-1 px-3 min-h-11 rounded-[var(--mm-radius-ctl)] text-sm font-black whitespace-nowrap bg-[var(--mm-ink)] text-[var(--mm-panel)] hover:brightness-95 transition-colors duration-200 cursor-pointer"
            >
              <Plus size={14} className="mr-0.5" />선수 추가
            </button>
          </div>
        ) : null}
      </div>

      {/* 선수 추가 폼 */}
      {showForm && isEditMode && (
        <div className="bg-[var(--mm-panel)] border border-[var(--mm-rule)] rounded-md p-4 space-y-3" style={{ borderLeftWidth: '3px', borderLeftColor: 'var(--mm-yellow-soft)' }}>
          <h3 className="font-black text-[20px] text-[var(--mm-ink)] tracking-tight">새 선수 추가</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              placeholder="이름 *"
              value={form.name}
              onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
              onKeyDown={e => e.key === 'Enter' && addPlayer()}
              className="bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)]"
            />
            <BirthDateInput
              value={form.birth_date}
              onChange={v => setForm(f => ({ ...f, birth_date: v }))}
            />
          </div>
          <div>
            <p className="t-label font-medium mb-2">포지션 (선택)</p>
            <div className="mm-seg gap-2">
              {POSITION_GROUPS.map(({ code, label }) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={form.position === code}
                  onClick={() => setForm(f => ({ ...f, position: f.position === code ? null : code }))}
                  className={`px-3 min-h-11 rounded-[var(--mm-radius-ctl)] text-sm font-bold whitespace-nowrap border transition-colors duration-200 cursor-pointer ${
                    form.position === code
                      ? 'bg-[var(--mm-ink)] border-[var(--mm-ink)] text-[var(--mm-panel)]'
                      : 'bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink-soft)] hover:border-[var(--mm-ink-soft)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={addPlayer}
              disabled={saving}
              className="mm-press inline-flex items-center gap-1 px-3 min-h-11 rounded-[var(--mm-radius-ctl)] text-sm font-black whitespace-nowrap bg-[var(--mm-ink)] text-[var(--mm-panel)] hover:brightness-95 disabled:opacity-50 transition-colors duration-200 cursor-pointer"
            >
              {saving ? <Loader2 size={14} className="animate-spin mr-1" /> : null}추가
            </button>
            <button
              onClick={() => setShowForm(false)}
              className="inline-flex items-center gap-1 px-3 min-h-11 rounded-[var(--mm-radius-ctl)] text-sm font-bold whitespace-nowrap border border-[var(--mm-rule)] text-[var(--mm-ink-soft)] hover:text-[var(--mm-ink)] transition-colors duration-200 cursor-pointer"
            >
              취소
            </button>
          </div>
        </div>
      )}

      {/* 달별 정규 멤버 — 분기 소속 위에 「이 달만」 덮어쓰기(120) */}
      {isEditMode && clubFeatures.monthly_roster && (
        <MonthlyRosterPanel
          leaders={leaderMap}
          onToggleLeader={toggleLeader}
          leagueId={leagueId}
          quarters={quarters}
          teams={teams}
          teamOverrides={teamOverrides}
          headers={leagueHeaders}
        />
      )}

      {/* 선수 정보 고치기는 위 명단 카드를 눌러 연 선수 카드에서 한다(2026-12-08 운영진 — 명단이 두 벌이었다).
          게스트는 위 명단에 안 나와서 여기 이름만 남긴다 — 누르면 같은 선수 카드(고치기·삭제). */}
      {isEditMode && guestPlayers.length > 0 && (
        <details className="group/guests rounded-md border border-[var(--mm-rule)] bg-[var(--mm-panel)] px-3">
          <summary className="flex items-center gap-2 min-h-11 cursor-pointer list-none select-none font-bold text-[var(--mm-ink-soft)] hover:text-[var(--mm-ink)]">
            <ChevronDown size={16} aria-hidden className="shrink-0 transition-transform group-open/guests:rotate-180" />
            게스트 <span className="text-sm font-medium text-[var(--mm-muted)] t-num">{guestPlayers.length}명</span>
          </summary>
          <div className="flex flex-wrap gap-2 pb-3">
            {guestPlayers.map(p => (
              <button key={p.id} type="button" onClick={() => setSelectedPlayer(p)}
                className="inline-flex items-center px-3 min-h-11 rounded-[var(--mm-radius-chip)] text-sm font-bold whitespace-nowrap border border-[var(--mm-rule)] bg-[var(--mm-panel-alt)] text-[var(--mm-ink)] cursor-pointer">
                {p.name}
              </button>
            ))}
          </div>
        </details>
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