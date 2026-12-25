'use client'
import { useState } from 'react'
import { X, ArrowRight, AlertTriangle, Search } from 'lucide-react'
import { toast } from 'sonner'
import { useEditMode } from '@/contexts/EditModeContext'
import type { Player } from '@/types/database'

interface Props {
  players: Player[]
  onClose: () => void
  onMerged: () => void
}

function PlayerPicker({
  label,
  players,
  selected,
  exclude,
  onSelect,
}: {
  label: string
  players: Player[]
  selected: Player | null
  exclude: string | null
  onSelect: (p: Player) => void
}) {
  const [query, setQuery] = useState('')
  const filtered = players.filter(p =>
    p.id !== exclude &&
    (p.name?.includes(query) || String(p.number).includes(query))
  )

  return (
    <div className="flex-1 min-w-0">
      <p className="text-xs font-bold text-[var(--mm-muted)] uppercase tracking-wider mb-8px">{label}</p>

      {selected ? (
        <div className="rounded-xl border border-[color:var(--mm-yellow)]/50 bg-[var(--mm-yellow-soft)] p-16px flex items-center gap-16px">
          <div className="w-9 h-9 rounded-full bg-[var(--mm-yellow)]/20 flex items-center justify-center text-[var(--mm-yellow-strong)] font-bold text-sm shrink-0">
            {selected.number}
          </div>
          <div className="min-w-0">
            <p className="font-bold text-[var(--mm-ink)] truncate">{selected.name}</p>
            <p className="text-xs text-[var(--mm-muted)]">#{selected.number} · {selected.position ?? '포지션 없음'}</p>
          </div>
          <button
            onClick={() => onSelect(null as unknown as Player)}
            className="ml-auto text-[var(--mm-muted)] hover:text-[var(--mm-ink)] shrink-0 cursor-pointer"
            aria-label="선택 해제"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--mm-rule)] bg-[var(--mm-panel)] overflow-hidden">
          <div className="flex items-center gap-8px px-16px py-8px border-b border-[var(--mm-rule)]">
            <Search size={14} className="text-[var(--mm-muted)] shrink-0" aria-hidden="true" />
            <input
              className="flex-1 bg-transparent text-sm text-[var(--mm-ink)] placeholder-[var(--mm-muted)] outline-none"
              placeholder="이름 또는 번호 검색"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </div>
          <ul className="max-h-44 overflow-y-auto">
            {filtered.length === 0 ? (
              <li className="px-16px py-16px text-xs text-[var(--mm-muted)]">검색 결과 없음</li>
            ) : filtered.map(p => (
              <li key={p.id}>
                <button
                  onClick={() => onSelect(p)}
                  className="w-full text-left px-4 py-2.5 hover:bg-[var(--mm-panel-alt)] flex items-center gap-3 transition-colors cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-full bg-[var(--mm-panel-alt)] flex items-center justify-center text-xs font-bold text-[var(--mm-ink)] shrink-0">
                    {p.number}
                  </span>
                  <span className="text-sm text-[var(--mm-ink)]">{p.name}</span>
                  {p.position && <span className="ml-auto text-xs text-[var(--mm-muted)]">{p.position}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export default function PlayerMergeModal({ players, onClose, onMerged }: Props) {
  const [keepPlayer, setKeepPlayer] = useState<Player | null>(null)
  const [mergePlayer, setMergePlayer] = useState<Player | null>(null)
  const [loading, setLoading] = useState(false)
  const { teamHeaders } = useEditMode()

  async function handleMerge() {
    if (!keepPlayer || !mergePlayer) return
    if (!confirm(`#${mergePlayer.number} ${mergePlayer.name}의 모든 기록을 #${keepPlayer.number} ${keepPlayer.name}에게 통합합니다.\n이 작업은 되돌릴 수 없습니다.`)) return

    setLoading(true)
    const res = await fetch('/api/players/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...teamHeaders },
      body: JSON.stringify({ keepId: keepPlayer.id, mergeId: mergePlayer.id }),
    })
    setLoading(false)

    if (res.ok) {
      toast.success(`통합 완료 — ${mergePlayer.name}의 기록이 ${keepPlayer.name}에게 이전되었습니다`)
      onMerged()
      onClose()
    } else {
      const data = await res.json()
      toast.error(`통합 실패: ${data.error}`)
    }
  }

  const canMerge = !!keepPlayer && !!mergePlayer

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center sm:p-16px"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="absolute inset-0 bg-[var(--mm-ink)]/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg h-[100dvh] sm:h-auto sm:max-h-[90vh] overflow-y-auto bg-[var(--mm-panel)] border-0 sm:border border-[var(--mm-rule)] rounded-none sm:rounded-2xl shadow-2xl">

        {/* 헤더 */}
        <div className="flex items-center justify-between px-16px pt-safe-or-4 pb-16px border-b border-[var(--mm-rule)]">
          <div>
            <h2 className="text-base font-bold text-[var(--mm-ink)]">선수 데이터 통합</h2>
            <p className="text-xs text-[var(--mm-muted)] mt-4px">중복 등록된 선수의 기록을 하나로 합칩니다</p>
          </div>
          <button onClick={onClose} className="text-[var(--mm-muted)] hover:text-[var(--mm-ink)] rounded-lg hover:bg-[var(--mm-panel-alt)] transition-colors cursor-pointer inline-flex items-center justify-center min-h-11 min-w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-yellow)]" aria-label="닫기">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* 선수 선택 */}
        <div className="p-16px">
          <div className="flex items-start gap-16px">
            <PlayerPicker
              label="통합될 선수 (삭제)"
              players={players}
              selected={mergePlayer}
              exclude={keepPlayer?.id ?? null}
              onSelect={p => setMergePlayer(p?.id ? p : null)}
            />

            <div className="flex flex-col items-center justify-center pt-24px shrink-0">
              <ArrowRight size={20} className="text-[var(--mm-muted)]" aria-hidden="true" />
            </div>

            <PlayerPicker
              label="유지할 선수 (기준)"
              players={players}
              selected={keepPlayer}
              exclude={mergePlayer?.id ?? null}
              onSelect={p => setKeepPlayer(p?.id ? p : null)}
            />
          </div>

          {/* 경고 */}
          <div className="mt-16px flex items-start gap-8px bg-yellow-950/40 border border-yellow-700/40 rounded-xl px-16px py-16px">
            <AlertTriangle size={16} className="text-yellow-500 shrink-0 mt-4px" aria-hidden="true" />
            <p className="text-xs text-yellow-300/80 leading-relaxed">
              <strong>통합될 선수</strong>의 모든 경기 이벤트·출전 기록이 <strong>유지할 선수</strong>에게 이전됩니다.
              통합된 선수는 비활성화되며 목록에서 사라집니다.
            </p>
          </div>
        </div>

        {/* 확인 버튼 */}
        <div className="px-16px pb-24px">
          <button
            onClick={handleMerge}
            disabled={!canMerge || loading}
            className="w-full py-3 rounded-xl font-bold text-sm transition-all cursor-pointer
              bg-red-600 hover:bg-red-500 text-white
              disabled:opacity-30 disabled:cursor-not-allowed"
          >
            {loading ? '통합 중...' : canMerge
              ? `#${mergePlayer!.number} ${mergePlayer!.name} → #${keepPlayer!.number} ${keepPlayer!.name} 통합`
              : '두 선수를 모두 선택하세요'}
          </button>
        </div>
      </div>
    </div>
  )
}
