'use client'
import { useState, useEffect } from 'react'
import { ArrowDown, ArrowUp, Shuffle, Check, BarChart3, Lock, LogIn } from 'lucide-react'
import type { DraftStatRow } from './DraftPlayerStatsModal'
import { overallScorePerGame } from '@/lib/leagueStats'

interface PlayerLite { id: string; name: string; number: number | null }
interface Props {
  leagueId: string
  availablePlayers: PlayerLite[]   // 아직 안 픽된 풀 선수 (드래프트되면 자동 제거)
  prevStats: Record<string, DraftStatRow>
  prevQuarterId: string | null
  prevQuarterLabel: string | null
  /** 부모(지난 분기 스탯)가 401 을 받았는지 — 이 컴포넌트의 전체 누적 요청과 OR 로 합쳐 쓴다 */
  gated?: boolean
  // 픽 기능 (현재 차례 단장에게만) — 선택 상태는 부모가 제어
  canPick?: boolean
  picking?: boolean
  selectedId?: string | null
  onSelectId?: (id: string | null) => void
  onPick?: (playerId: string) => void
  onShowStats?: (p: PlayerLite) => void
}

type SortKey = ColKey | 'name'
type ColKey = 'gp' | 'ppg' | 'rpg' | 'apg' | 'spg' | 'bpg' | 'topg' | 'fg_pct' | 'fg3_pct' | 'ft_pct' | 'overall'
const COLS: { key: ColKey; label: string; pct?: boolean }[] = [
  { key: 'gp', label: '일' },
  { key: 'ppg', label: '득점' },
  { key: 'rpg', label: '리바' },
  { key: 'apg', label: '어시' },
  { key: 'spg', label: '스틸' },
  { key: 'bpg', label: '블록' },
  { key: 'topg', label: '턴오버' },
  { key: 'fg_pct', label: '야투%', pct: true },
  { key: 'fg3_pct', label: '3점%', pct: true },
  { key: 'ft_pct', label: '자유투%', pct: true },
  { key: 'overall', label: '종합' },
]

function overallOf(s?: DraftStatRow): number {
  if (!s || s.gp <= 0) return 0
  return overallScorePerGame({ ppg: s.ppg, rpg: s.rpg, apg: s.apg, spg: s.spg, bpg: s.bpg, topg: s.topg })
}

export default function DraftStatTable({ leagueId, availablePlayers, prevStats, prevQuarterId, prevQuarterLabel, gated = false, canPick, picking, selectedId = null, onSelectId, onPick, onShowStats }: Props) {
  const [scope, setScope] = useState<'prev' | 'all'>('prev')
  const [allStats, setAllStats] = useState<Record<string, DraftStatRow>>({})
  const [sortKey, setSortKey] = useState<SortKey>('overall')
  const [dir, setDir] = useState<'desc' | 'asc'>('desc')
  const [selfGated, setSelfGated] = useState(false)

  useEffect(() => {
    fetch(`/api/leagues/${leagueId}/stats?unit=round`)
      .then(async r => {
        // 회원 전용 스탯 잠금 — 401 이면 빈 표가 아니라 로그인 안내를 보여준다
        if (r.status === 401) { setSelfGated(true); setAllStats({}); return }
        setSelfGated(false)
        const d = await r.json() as { players?: DraftStatRow[] }
        const m: Record<string, DraftStatRow> = {}
        for (const p of d.players ?? []) m[p.player_id] = p
        setAllStats(m)
      })
      .catch(() => null)
  }, [leagueId])

  const isGated = gated || selfGated
  // 잠긴 상태에서는 모든 지표가 0 이라 '종합' 정렬이 무의미하다 → 이름순으로 떨어뜨린다
  const activeSort: SortKey = isGated && sortKey === 'overall' ? 'name' : sortKey

  // 선택한 선수가 이미 픽되어 목록에서 사라지면 자동 무효화 (파생값)
  const activeId = selectedId && availablePlayers.some(p => p.id === selectedId) ? selectedId : null
  const data = scope === 'prev' ? prevStats : allStats

  function valOf(p: PlayerLite, key: ColKey): number {
    const s = data[p.id]
    if (key === 'overall') return overallOf(s)
    return s ? Number(s[key] ?? 0) : 0
  }

  function clickHeader(key: SortKey) {
    if (activeSort === key) setDir(d => (d === 'desc' ? 'asc' : 'desc'))
    else { setSortKey(key); setDir(key === 'name' ? 'asc' : 'desc') }
  }

  function recommend() {
    if (availablePlayers.length === 0 || isGated) return
    // 추천은 항상 지난 분기 기준 (자동픽과 동일)
    let best = availablePlayers[0].id, bestScore = -1
    for (const p of availablePlayers) { const sc = overallOf(prevStats[p.id]); if (sc > bestScore) { bestScore = sc; best = p.id } }
    if (bestScore <= 0) best = availablePlayers[Math.floor(Math.random() * availablePlayers.length)].id
    onSelectId?.(best)
  }

  const rows = [...availablePlayers].sort((a, b) => {
    if (activeSort === 'name') {
      const c = a.name.localeCompare(b.name, 'ko')
      return dir === 'desc' ? -c : c
    }
    const av = valOf(a, activeSort), bv = valOf(b, activeSort)
    return dir === 'desc' ? bv - av : av - bv
  })
  const selectedName = availablePlayers.find(p => p.id === activeId)?.name

  return (
    <div className="bg-[color:var(--mm-panel)] border border-[color:var(--mm-rule)] rounded-xl overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[color:var(--mm-rule)] flex items-center gap-2 flex-wrap">
        <p className="text-sm font-bold text-[color:var(--mm-ink)]">남은 선수 성적표</p>
        <span className="text-sm text-[color:var(--mm-ink-soft)]">{availablePlayers.length}명 · 지표 클릭 정렬{canPick ? ' · 행 선택 후 픽' : ''}</span>
        <div className="ml-auto flex items-center gap-2">
          {canPick && !isGated && (
            <button onClick={recommend} className="inline-flex items-center gap-1 text-sm px-3 min-h-11 rounded-[var(--mm-radius-ctl)] bg-purple-700/70 hover:bg-purple-600 text-purple-100 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400">
              <Shuffle size={14} /> 랜덤픽(추천)
            </button>
          )}
          <div className="flex bg-[color:var(--mm-panel-alt)] rounded-lg p-0.5">
            {(['prev', 'all'] as const).map(s => (
              <button key={s} onClick={() => setScope(s)}
                className={`px-3 min-h-11 rounded-[var(--mm-radius-ctl)] text-sm font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${scope === s ? 'bg-blue-600 text-[#fff]' : 'text-[color:var(--mm-ink-soft)] hover:text-[color:var(--mm-ink)]'}`}>
                {s === 'prev' ? (prevQuarterLabel ?? '지난 분기') : '전체 누적'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 스탯 잠금 안내 — 빈칸(—)만 보여주면 "기록이 없다"로 오해한다 */}
      {isGated && (
        <div className="px-4 py-2.5 border-b border-[color:var(--mm-rule)] bg-[color:var(--mm-panel-alt)]/40 flex items-center gap-2 flex-wrap">
          <Lock size={16} className="text-amber-300 shrink-0" aria-hidden />
          <span className="text-sm text-[color:var(--mm-ink)]">로그인하면 지난 분기 성적이 보입니다</span>
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('mm-open-login'))}
            className="mm-press ml-auto inline-flex items-center gap-1.5 px-3 min-h-11 rounded-[var(--mm-radius-ctl)] bg-amber-500 hover:brightness-95 text-[color:var(--mm-black)] text-sm font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
            <LogIn size={16} aria-hidden /> 로그인
          </button>
        </div>
      )}

      {scope === 'prev' && !prevQuarterId ? (
        <div className="p-6 text-center text-sm text-[color:var(--mm-muted)]">지난 분기가 없습니다. ‘전체 누적’을 선택하세요.</div>
      ) : (
        <div className="max-h-[460px] overflow-y-auto">
          <table className="mm-fit text-sm">
            <thead className="sticky top-0 bg-[color:var(--mm-panel)] z-10">
              <tr className="border-b border-[color:var(--mm-rule)] text-[color:var(--mm-ink-soft)]">
                <th onClick={() => clickHeader('name')}
                  className="text-left p-2.5 font-bold bg-[color:var(--mm-panel)] cursor-pointer hover:text-[color:var(--mm-ink)] select-none">
                  <span className="inline-flex items-center gap-0.5">
                    선수
                    {activeSort === 'name' && (dir === 'desc' ? <ArrowDown size={14} className="shrink-0" /> : <ArrowUp size={14} className="shrink-0" />)}
                  </span>
                </th>
                {COLS.map(c => (
                  <th key={c.key} onClick={() => clickHeader(c.key)}
                    className="text-center p-2.5 font-bold cursor-pointer hover:text-[color:var(--mm-ink)] select-none">
                    <span className="inline-flex items-center gap-0.5">
                      {c.label}
                      {activeSort === c.key && (dir === 'desc' ? <ArrowDown size={14} className="shrink-0" /> : <ArrowUp size={14} className="shrink-0" />)}
                    </span>
                  </th>
                ))}
                {canPick && <th className="p-2.5"></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map(p => {
                const s = data[p.id]
                const sel = activeId === p.id
                return (
                  <tr key={p.id}
                    onClick={canPick ? () => onSelectId?.(sel ? null : p.id) : undefined}
                    className={`border-b border-[color:var(--mm-rule)]/30 ${canPick ? 'cursor-pointer' : ''} ${sel ? 'bg-emerald-700/30' : 'hover:bg-[color:var(--mm-panel-alt)]/30'}`}>
                    <td className={`p-2.5 text-base text-left ${sel ? 'bg-emerald-900/40' : 'bg-[color:var(--mm-panel)]'}`}>
                      <div className="flex items-center gap-1.5">
                        {onShowStats && (
                          <button onClick={e => { e.stopPropagation(); onShowStats(p) }}
                            title="지난 분기 상세 스탯·랭킹" className="text-blue-400 hover:text-blue-300 cursor-pointer shrink-0">
                            <BarChart3 size={14} />
                          </button>
                        )}
                        <span className="text-[color:var(--mm-ink)] font-bold">{p.name}</span>
                        {p.number != null && <span className="text-[color:var(--mm-ink-soft)] text-sm">#{p.number}</span>}
                      </div>
                    </td>
                    {COLS.map(c => {
                      const v = valOf(p, c.key)
                      const display = !s || s.gp <= 0 ? '—'
                        : c.key === 'gp' ? String(s.gp)
                        : c.key === 'overall' ? v.toFixed(1)
                        : c.pct ? `${v.toFixed(1)}%`
                        : v.toFixed(1)
                      const isSort = activeSort === c.key
                      return (
                        <td key={c.key} className={`t-td ${isSort ? 'text-amber-300 font-bold' : 'text-[color:var(--mm-ink)]'}`}>
                          {display}
                        </td>
                      )
                    })}
                    {canPick && (
                      <td className="p-2 text-center">
                        {sel ? <Check size={16} className="text-emerald-300 inline" /> : <span className="text-sm text-[color:var(--mm-ink-soft)]">선택</span>}
                      </td>
                    )}
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr><td colSpan={COLS.length + (canPick ? 2 : 1)} className="p-6 text-center text-[color:var(--mm-muted)]">남은 선수가 없습니다.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 픽 확정 바 */}
      {canPick && selectedId && (
        <div className="p-3 border-t border-emerald-800/40 bg-emerald-950/30">
          <button onClick={() => onPick?.(selectedId)} disabled={!!picking}
            className="w-full py-2.5 rounded-[var(--mm-radius-ctl)] bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-[#fff] font-bold cursor-pointer flex items-center justify-center gap-2">
            <Check size={16} /> {picking ? '픽 처리 중...' : `${selectedName} 최종 확인 (픽)`}
          </button>
        </div>
      )}
    </div>
  )
}
