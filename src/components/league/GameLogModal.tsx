'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { extractYouTubeId } from '@/lib/youtube/utils'
import { toast } from 'sonner'
import { Loader2, Trash2, Pencil, Check, X, RotateCcw } from 'lucide-react'
import dynamic from 'next/dynamic'

const PlayerQuickViewModal = dynamic(() => import('@/components/league/PlayerQuickViewModal'), { ssr: false })
import { useGameStore } from '@/store/gameStore'
import { textOnBg } from '@/lib/util/contrastColor'

type RosterPlayer = { id: string; name: string; number?: number | null; team_id?: string }

type EventRow = {
  id: string
  type: string
  result: string | null
  points: number
  league_player_id: string | null
  related_player_id: string | null
  team_id: string | null
  video_timestamp: number | null
  quarter?: number | null
  created_at: string
}

const EVENT_OPTS = [
  { v: 'shot_3p',       l: '3점슛'        },
  { v: 'shot_2p_mid',   l: '미들슛'       },
  { v: 'shot_layup',    l: '레이업'       },
  { v: 'shot_post',     l: '골밑슛'       },
  { v: 'free_throw',    l: '자유투'       },
  { v: 'and_one',       l: '앤드원 +1'    },
  { v: 'ft_2pt',        l: '2점슛 파울(2점)' },
  { v: 'ft_3pt_1',      l: '3점슛 파울 1구(2점)' },
  { v: 'ft_3pt_2',      l: '3점슛 파울 2구(1점)' },
  { v: 'oreb',          l: '공격리바운드'  },
  { v: 'dreb',          l: '수비리바운드'  },
  { v: 'steal',         l: '스틸'         },
  { v: 'block',         l: '블록'         },
  { v: 'turnover',      l: '턴오버'       },
]

const SHOT_TYPES = ['shot_3p', 'shot_2p_mid', 'shot_layup', 'shot_post']
const FT_TYPES   = ['free_throw', 'ft_2pt', 'ft_3pt_1', 'ft_3pt_2']
const REB_TYPES  = ['oreb', 'dreb']
const DEF_TYPES  = ['steal', 'block', 'turnover', 'foul']
const FT_ALL     = ['free_throw', 'ft_2pt', 'ft_3pt_1', 'ft_3pt_2', 'and_one']

function getLabel(type: string) { return EVENT_OPTS.find(e => e.v === type)?.l ?? type }

function fmtTs(sec: number | null): string {
  if (sec == null || sec < 0) return '—'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function eventColor(type: string, result: string | null) {
  const isMade = result === 'made'
  const isMiss = result === 'missed'
  if ([...SHOT_TYPES, ...FT_TYPES].includes(type)) {
    if (isMade) return 'text-green-400'
    if (isMiss) return 'text-red-400'
  }
  if (type === 'steal')    return 'text-purple-400'
  if (type === 'block')    return 'text-indigo-400'
  if (type === 'oreb' || type === 'dreb') return 'text-yellow-400'
  if (type === 'turnover') return 'text-red-500'
  if (type === 'foul')     return 'text-orange-400'
  return 'text-[color:var(--mm-ink-soft)]'
}

interface Props {
  /** 이 경기·쿼터의 영상 주소 — 주면 시각을 눌렀을 때 이 창 안에서 재생한다(2026-11-23 운영진: 뒤 화면으로 가면 필터가 풀려 다시 찾아야 했다) */
  videoForQuarter?: (quarter: number | null) => string | null
  gameId: string
  leagueId: string
  leagueHeaders: Record<string, string>
  allPlayers: RosterPlayer[]
  onCourtIds?: string[]   // 현재 코트에 있는 선수 ID — 수정 드롭다운 필터용
  isEditMode: boolean
  onClose: () => void
  onChanged: () => void
  homeTeam?: { id: string; name: string; color: string }
  awayTeam?: { id: string; name: string; color: string }
}

export default function GameLogModal({ videoForQuarter, gameId, leagueId, leagueHeaders, allPlayers, onCourtIds, isEditMode, onClose, onChanged, homeTeam, awayTeam }: Props) {
  const [events, setEvents] = useState<EventRow[]>([])
  const [loading, setLoading] = useState(true)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState({ type: '', result: '', playerId: '', relatedId: '' })
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [resetting, setResetting] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [quickViewId, setQuickViewId] = useState<string | null>(null)

  // Filter states
  const [filterTeam, setFilterTeam] = useState<'all' | string>('all')
  const [filterPlayer, setFilterPlayer] = useState<string>('all')
  const [filterEventGroup, setFilterEventGroup] = useState<'all' | 'shot' | 'reb' | 'def' | 'ft'>('all')
  const [filterResult, setFilterResult] = useState<'all' | 'made' | 'missed'>('all')

  const ytPlayer = useGameStore(s => s.ytPlayer)
  const playerMap = Object.fromEntries(allPlayers.map(p => [p.id, p]))

  // 수정 드롭다운: 코트 선수만. 단, 현재 선택된 선수(코트에 없을 수도 있음)는 무조건 포함해서 선택 유지.
  function editPlayerOptions(currentId: string | undefined | null): RosterPlayer[] {
    if (!onCourtIds || onCourtIds.length === 0) return allPlayers
    const courtSet = new Set(onCourtIds)
    const onCourt = allPlayers.filter(p => courtSet.has(p.id))
    if (currentId && !courtSet.has(currentId)) {
      const cur = allPlayers.find(p => p.id === currentId)
      if (cur) return [cur, ...onCourt]
    }
    return onCourt
  }

  // 창 안 재생기 — 누른 기록의 2초 전부터 재생. 창을 닫지 않으니 필터가 그대로 남는다.
  const [inline, setInline] = useState<{ vid: string; t: number; key: string } | null>(null)
  function playInline(e: EventRow) {
    if (e.video_timestamp == null || !videoForQuarter) return false
    const url = videoForQuarter(e.quarter ?? null)
    const vid = url ? extractYouTubeId(url) : null
    if (!vid) return false
    try { ytPlayer?.pauseVideo() } catch {}
    setInline({ vid, t: Math.max(0, Math.floor(e.video_timestamp) - 2), key: e.id })
    return true
  }
  function seekToTimestamp(sec: number | null) {
    if (sec == null || !ytPlayer) return
    try { ytPlayer.seekTo(sec, true); ytPlayer.unMute(); ytPlayer.playVideo() } catch {}
  }

  const loadEvents = useCallback(async () => {
    setLoading(true)
    try {
      const r = await fetch(`/api/leagues/${leagueId}/events?gameId=${gameId}`)
      if (r.ok) setEvents((await r.json() as EventRow[]).reverse())
    } finally { setLoading(false) }
  }, [leagueId, gameId])

  useEffect(() => { loadEvents() }, [loadEvents])
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  // Filtered events
  const filteredEvents = useMemo(() => {
    return events.filter(e => {
      if (filterTeam !== 'all') {
        // 이벤트 team_id 우선, 없으면 playerMap fallback (비정규 선수 포함)
        const effectiveTeam = e.team_id ?? (e.league_player_id ? playerMap[e.league_player_id]?.team_id : null)
        if (effectiveTeam !== filterTeam) return false
      }
      if (filterPlayer !== 'all' && e.league_player_id !== filterPlayer) return false
      if (filterEventGroup !== 'all') {
        if (filterEventGroup === 'shot' && !SHOT_TYPES.includes(e.type)) return false
        if (filterEventGroup === 'reb' && !REB_TYPES.includes(e.type)) return false
        if (filterEventGroup === 'def' && !DEF_TYPES.includes(e.type)) return false
        if (filterEventGroup === 'ft' && !FT_ALL.includes(e.type)) return false
      }
      if (filterResult !== 'all') {
        const hasResult = [...SHOT_TYPES, ...FT_ALL].includes(e.type)
        if (!hasResult) return false
        if (e.result !== filterResult) return false
      }
      return true
    })
  }, [events, filterTeam, filterPlayer, filterEventGroup, filterResult])

  // Unique players who appear in events
  const eventPlayerIds = useMemo(() => {
    const ids = new Set<string>()
    events.forEach(e => { if (e.league_player_id) ids.add(e.league_player_id) })
    return Array.from(ids)
  }, [events])

  const isFiltered = filterTeam !== 'all' || filterPlayer !== 'all' || filterEventGroup !== 'all' || filterResult !== 'all'
  const showResultFilter = filterEventGroup === 'all' || filterEventGroup === 'shot' || filterEventGroup === 'ft'

  async function handleDelete(id: string) {
    setDeletingId(id)
    const r = await fetch(`/api/leagues/${leagueId}/events/${id}`, { method: 'DELETE', headers: leagueHeaders })
    setDeletingId(null)
    if (!r.ok) { toast.error('삭제 실패'); return }
    toast.success('기록 삭제됨')
    await loadEvents()
    onChanged()
  }

  function startEdit(e: EventRow) {
    setEditingId(e.id)
    setEditForm({
      type: e.type,
      result: e.result ?? '',
      playerId: e.league_player_id ?? '',
      relatedId: e.related_player_id ?? '',
    })
  }

  async function handleSave(id: string) {
    setSaving(true)
    const isShotType = SHOT_TYPES.includes(editForm.type)
    const isFtType   = FT_ALL.includes(editForm.type)
    const needsResult = isShotType || isFtType
    const body: Record<string, unknown> = {
      type: editForm.type,
      result: needsResult ? (editForm.result || null) : null,
      league_player_id: editForm.playerId || null,
      related_player_id: isShotType ? (editForm.relatedId || null) : null,
      team_id: editForm.playerId ? (playerMap[editForm.playerId]?.team_id ?? null) : null,
    }
    const r = await fetch(`/api/leagues/${leagueId}/events/${id}`, {
      method: 'PATCH',
      headers: { ...leagueHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    setSaving(false)
    if (!r.ok) { toast.error('수정 실패'); return }
    toast.success('기록 수정됨')
    setEditingId(null)
    await loadEvents()
    onChanged()
  }

  async function handleReset() {
    setResetting(true)
    const r = await fetch(`/api/leagues/${leagueId}/games/${gameId}/reset`, { method: 'DELETE', headers: leagueHeaders })
    setResetting(false)
    setConfirmReset(false)
    if (!r.ok) { toast.error('초기화 실패'); return }
    toast.success('경기 스탯이 초기화됐습니다')
    await loadEvents()
    onChanged()
  }

  const isShotType = SHOT_TYPES.includes(editForm.type)
  const isFtType   = FT_ALL.includes(editForm.type)
  const needsResult = isShotType || isFtType

  // Chip style helpers
  const chipBase = 'px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer transition-colors'
  const chipInactive = `${chipBase} border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)] text-[color:var(--mm-ink-soft)] hover:border-[color:var(--mm-muted)]`
  const chipActive = `${chipBase} bg-blue-600 border-blue-500 text-[#fff]`

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="기록 내역" className="relative bg-[color:var(--mm-ground)] border-0 sm:border border-[color:var(--mm-rule)] rounded-none sm:rounded-2xl w-full max-w-2xl h-[100dvh] sm:h-auto sm:max-h-[88vh] flex flex-col z-10 shadow-2xl mm-modal-in">

        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-safe-or-3 pb-3.5 border-b border-[color:var(--mm-rule)] shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="text-[color:var(--mm-ink)] font-black text-sm">기록 내역</h2>
            {!loading && (
              <span className="text-xs text-[color:var(--mm-muted)]">
                {isFiltered ? `${filteredEvents.length}/${events.length}개` : `${events.length}개`}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isEditMode && (
              <button
                onClick={() => setConfirmReset(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--mm-radius-ctl)] bg-red-900/30 hover:bg-red-900/50 border border-red-800/40 text-red-400 text-xs font-bold cursor-pointer transition-colors"
              >
                <RotateCcw size={14} />
                전체 초기화
              </button>
            )}
            <button type="button" onClick={onClose} aria-label="닫기" className="rounded-[var(--mm-radius-ctl)] hover:bg-[color:var(--mm-panel-alt)] text-[color:var(--mm-muted)] hover:text-[color:var(--mm-ink)] cursor-pointer transition-colors inline-flex items-center justify-center min-h-11 min-w-11">
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Filter bar */}
        <div className="shrink-0 px-4 py-2.5 border-b border-[color:var(--mm-rule)] space-y-2">
          {/* Row 1: Team + Result */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="mm-seg gap-1">
              <button
                onClick={() => setFilterTeam('all')}
                className={filterTeam === 'all' ? chipActive : chipInactive}
              >전체</button>
              {homeTeam && (
                <button
                  onClick={() => setFilterTeam(filterTeam === homeTeam.id ? 'all' : homeTeam.id)}
                  className={chipBase + (filterTeam === homeTeam.id ? '' : ' border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)] text-[color:var(--mm-ink-soft)] hover:border-[color:var(--mm-muted)]')}
                  // 팀 컬러가 흰색이면 하드코딩 text-white 가 사라진다 → textOnBg 로 대비색 결정 (2026-08-08 핫픽스)
                  style={filterTeam === homeTeam.id ? { backgroundColor: homeTeam.color, borderColor: homeTeam.color, color: textOnBg(homeTeam.color) } : undefined}
                >{homeTeam.name}</button>
              )}
              {awayTeam && (
                <button
                  onClick={() => setFilterTeam(filterTeam === awayTeam.id ? 'all' : awayTeam.id)}
                  className={chipBase + (filterTeam === awayTeam.id ? '' : ' border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)] text-[color:var(--mm-ink-soft)] hover:border-[color:var(--mm-muted)]')}
                  style={filterTeam === awayTeam.id ? { backgroundColor: awayTeam.color, borderColor: awayTeam.color, color: textOnBg(awayTeam.color) } : undefined}
                >{awayTeam.name}</button>
              )}
            </div>
            {showResultFilter && (
              <div className="mm-seg gap-1">
                <button onClick={() => setFilterResult('all')} className={filterResult === 'all' ? chipActive : chipInactive}>전체</button>
                <button onClick={() => setFilterResult(filterResult === 'made' ? 'all' : 'made')} className={filterResult === 'made' ? chipActive : chipInactive}>성공</button>
                <button onClick={() => setFilterResult(filterResult === 'missed' ? 'all' : 'missed')} className={filterResult === 'missed' ? chipActive : chipInactive}>실패</button>
              </div>
            )}
          </div>

          {/* Row 2: Event group + Player */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="mm-seg gap-1">
              {(['all', 'shot', 'reb', 'def', 'ft'] as const).map(g => (
                <button
                  key={g}
                  onClick={() => { setFilterEventGroup(g); if (g !== 'shot' && g !== 'ft') setFilterResult('all') }}
                  className={filterEventGroup === g ? chipActive : chipInactive}
                >
                  {g === 'all' ? '전체' : g === 'shot' ? '슛' : g === 'reb' ? '리바운드' : g === 'def' ? '수비' : '자유투'}
                </button>
              ))}
            </div>
            <select
              value={filterPlayer}
              onChange={e => setFilterPlayer(e.target.value)}
              className="bg-[color:var(--mm-panel)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink-soft)] text-xs rounded-lg px-2 py-1 cursor-pointer"
            >
              <option value="all">전체 선수</option>
              {eventPlayerIds.map(id => {
                const p = playerMap[id]
                if (!p) return null
                return (
                  <option key={id} value={id}>
                    {p.number != null ? `#${p.number} ` : ''}{p.name}
                  </option>
                )
              })}
            </select>
          </div>
        </div>

        {/* Event list */}
        {inline && (
          <div className="shrink-0 px-4 pt-3">
            <div className="relative w-full aspect-video overflow-hidden" style={{ background: '#000', borderRadius: 'var(--mm-radius-ctl)' }}>
              <iframe key={`${inline.vid}-${inline.t}-${inline.key}`}
                src={`https://www.youtube.com/embed/${inline.vid}?start=${inline.t}&autoplay=1&playsinline=1&rel=0`}
                title="기록 장면" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
                className="absolute inset-0 w-full h-full" />
            </div>
            <div className="flex justify-end mt-1.5">
              <button type="button" onClick={() => setInline(null)} className="text-xs font-bold px-2.5 py-1 cursor-pointer"
                style={{ color: 'var(--mm-muted)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }}>영상 닫기</button>
            </div>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1.5">
          {loading ? (
            <div className="flex justify-center py-10"><Loader2 size={20} className="animate-spin text-[color:var(--mm-muted)]" /></div>
          ) : filteredEvents.length === 0 ? (
            <p className="text-center text-sm text-[color:var(--mm-muted)] py-10">
              {isFiltered && events.length > 0 ? '필터 조건에 맞는 기록이 없습니다' : '아직 기록이 없습니다'}
            </p>
          ) : filteredEvents.map(e => {
            const player    = e.league_player_id ? playerMap[e.league_player_id] : null
            const relPlayer = e.related_player_id ? playerMap[e.related_player_id] : null
            const isEditing = editingId === e.id

            if (isEditing) {
              return (
                <div key={e.id} className="bg-[color:var(--mm-panel)] border border-blue-500/40 rounded-xl p-3.5 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-[color:var(--mm-muted)] block mb-1">선수</label>
                      <select value={editForm.playerId} onChange={ev => setEditForm(f => ({ ...f, playerId: ev.target.value }))}
                        className="w-full bg-[color:var(--mm-panel-alt)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] text-xs rounded-lg px-2 py-1.5">
                        <option value="">없음</option>
                        {editPlayerOptions(editForm.playerId).map(p => <option key={p.id} value={p.id}>{p.number != null ? `#${p.number} ` : ''}{p.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-[color:var(--mm-muted)] block mb-1">기록 종류</label>
                      <select value={editForm.type} onChange={ev => setEditForm(f => ({ ...f, type: ev.target.value, result: '', relatedId: '' }))}
                        className="w-full bg-[color:var(--mm-panel-alt)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] text-xs rounded-lg px-2 py-1.5">
                        {EVENT_OPTS.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
                      </select>
                    </div>
                  </div>

                  {needsResult && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs text-[color:var(--mm-muted)] block mb-1">결과</label>
                        <select value={editForm.result} onChange={ev => setEditForm(f => ({ ...f, result: ev.target.value }))}
                          className="w-full bg-[color:var(--mm-panel-alt)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] text-xs rounded-lg px-2 py-1.5">
                          <option value="">없음</option>
                          <option value="made">성공</option>
                          <option value="missed">실패</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {isShotType && (
                    <div>
                      <label className="text-xs text-[color:var(--mm-muted)] block mb-1">어시스트 선수</label>
                      <select value={editForm.relatedId} onChange={ev => setEditForm(f => ({ ...f, relatedId: ev.target.value }))}
                        className="w-full bg-[color:var(--mm-panel-alt)] border border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] text-xs rounded-lg px-2 py-1.5">
                        <option value="">없음</option>
                        {editPlayerOptions(editForm.relatedId).filter(p => p.id !== editForm.playerId).map(p => (
                          <option key={p.id} value={p.id}>{p.number != null ? `#${p.number} ` : ''}{p.name}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex gap-2 pt-0.5">
                    <button onClick={() => handleSave(e.id)} disabled={saving}
                      className="flex-1 flex items-center justify-center gap-1.5 py-2 bg-blue-600 hover:bg-blue-500 text-[#fff] text-xs font-bold rounded-[var(--mm-radius-ctl)] cursor-pointer disabled:opacity-50 transition-colors">
                      {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}저장
                    </button>
                    <button onClick={() => setEditingId(null)}
                      className="flex-1 py-2 bg-[color:var(--mm-panel-alt)] hover:bg-[color:var(--mm-rule)] text-[color:var(--mm-ink)] text-xs font-bold rounded-[var(--mm-radius-ctl)] cursor-pointer transition-colors">
                      취소
                    </button>
                  </div>
                </div>
              )
            }

            return (
              <div key={e.id}
                className="flex items-center gap-3 px-3 py-2.5 bg-[color:var(--mm-panel)]/60 border border-[color:var(--mm-rule)]/40 rounded-xl hover:border-[color:var(--mm-rule)]/60 transition-colors group">
                {/* 타임스탬프 — 클릭 시 영상 해당 시간으로 이동 */}
                <div className="shrink-0 w-10 text-center">
                  {e.video_timestamp != null && (ytPlayer || videoForQuarter) ? (
                    <button
                      onClick={() => { if (!playInline(e)) seekToTimestamp(e.video_timestamp) }}
                      style={inline?.key === e.id ? { outline: '2px solid var(--mm-yellow-strong)', borderRadius: 4 } : undefined}
                      className="text-xs font-mono font-bold text-blue-500 hover:text-blue-300 tabular-nums cursor-pointer transition-colors hover:underline underline-offset-2"
                      title="클릭하여 해당 시간으로 이동"
                    >
                      {fmtTs(e.video_timestamp)}
                    </button>
                  ) : (
                    <span className="text-xs font-mono font-bold text-[color:var(--mm-muted)] tabular-nums">
                      {fmtTs(e.video_timestamp)}
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={() => e.league_player_id && setQuickViewId(e.league_player_id)}
                      className="text-[color:var(--mm-ink)] text-sm font-bold hover:text-blue-300 transition-colors cursor-pointer hover:underline underline-offset-2"
                    >
                      {player ? `${player.number != null ? `#${player.number} ` : ''}${player.name}` : '—'}
                    </button>
                    <span className={`text-xs font-bold ${eventColor(e.type, e.result)}`}>{getLabel(e.type)}</span>
                    {e.result && (
                      <span className={`text-xs px-1.5 py-0.5 rounded font-bold ${e.result === 'made' ? 'bg-green-900/50 text-green-400' : 'bg-red-900/50 text-red-400'}`}>
                        {e.result === 'made' ? '성공' : '실패'}
                      </span>
                    )}
                    {e.points > 0 && e.result === 'made' && (
                      <span className="text-xs text-yellow-400 font-bold">+{e.points}점</span>
                    )}
                  </div>
                  {relPlayer && (
                    <p className="text-xs text-[color:var(--mm-muted)]">
                      어시스트 → {relPlayer.number != null ? `#${relPlayer.number} ` : ''}{relPlayer.name}
                    </p>
                  )}
                </div>

                {isEditMode && (
                  <div className="flex items-center gap-1 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    <button onClick={() => startEdit(e)}
                      className="rounded-[var(--mm-radius-ctl)] bg-[color:var(--mm-panel-alt)] hover:bg-blue-900/40 text-[color:var(--mm-muted)] hover:text-blue-400 cursor-pointer transition-colors inline-flex items-center justify-center min-h-11 min-w-11">
                      <Pencil size={14} />
                    </button>
                    <button onClick={() => handleDelete(e.id)} disabled={deletingId === e.id}
                      className="rounded-[var(--mm-radius-ctl)] bg-[color:var(--mm-panel-alt)] hover:bg-red-900/40 text-[color:var(--mm-muted)] hover:text-red-400 cursor-pointer transition-colors disabled:opacity-50 inline-flex items-center justify-center min-h-11 min-w-11">
                      {deletingId === e.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {!isEditMode && (
          <div className="px-5 py-2.5 border-t border-[color:var(--mm-rule)] shrink-0">
            <p className="text-xs text-[color:var(--mm-muted)] text-center">수정/삭제하려면 편집 모드를 활성화하세요</p>
          </div>
        )}
      </div>

      {/* 초기화 확인 다이얼로그 */}
      {confirmReset && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setConfirmReset(false)} />
          <div className="relative bg-[color:var(--mm-panel)] border border-red-800/50 rounded-2xl p-6 w-full max-w-sm z-10 space-y-4">
            <div className="text-center space-y-2">
              <RotateCcw size={24} className="text-red-400 mx-auto" />
              <h3 className="text-[color:var(--mm-ink)] font-black text-base">경기 스탯 초기화</h3>
              <p className="text-[color:var(--mm-ink-soft)] text-sm">이 경기의 모든 기록이 삭제되고 스코어가 0으로 초기화됩니다.<br/>이 작업은 되돌릴 수 없습니다.</p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setConfirmReset(false)}
                className="flex-1 py-2.5 bg-[color:var(--mm-panel-alt)] hover:bg-[color:var(--mm-rule)] text-[color:var(--mm-ink)] text-sm font-bold rounded-[var(--mm-radius-ctl)] cursor-pointer transition-colors">
                취소
              </button>
              <button onClick={handleReset} disabled={resetting}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-red-600 hover:bg-red-500 text-[#fff] text-sm font-bold rounded-[var(--mm-radius-ctl)] cursor-pointer disabled:opacity-50 transition-colors">
                {resetting ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                초기화
              </button>
            </div>
          </div>
        </div>
      )}

      {quickViewId && (
        <PlayerQuickViewModal
          leagueId={leagueId}
          playerId={quickViewId}
          playerName={playerMap[quickViewId]?.name ?? ''}
          onClose={() => setQuickViewId(null)}
        />
      )}
    </div>
  )
}
