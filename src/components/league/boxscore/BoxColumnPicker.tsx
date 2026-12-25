'use client'
// 박스스코어 열 고르기(2026-12-25 운영진 「광고 리포트처럼 열을 고르게」)
//   운영진만 보인다 · 저장하면 모든 회원 화면이 같은 열(동호회 설정 boxscore_cols).
import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Columns3 } from 'lucide-react'
import Sheet from '@/components/league/ui/Sheet'
import { useClub } from '@/contexts/ClubContext'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { BOX_COLS, type BoxColKey } from '@/lib/boxscore/columns'
import { useBoxColumns } from '@/lib/boxscore/useBoxColumns'

const DEFAULT: BoxColKey[] = ['pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'fg', 'fg3', 'ft']

export default function BoxColumnPicker({ leagueId }: { leagueId: string }) {
  const { cols } = useBoxColumns()
  const { settings } = useClub()
  const { isEditMode, leagueHeaders } = useLeagueEditMode()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Set<BoxColKey>>(new Set())
  const [saving, setSaving] = useState(false)
  const list = BOX_COLS.filter(c => c.key !== 'pf' || settings.record_fouls)
  const picked = BOX_COLS.map(c => c.key).filter(k => draft.has(k))

  function start() { setDraft(new Set(cols ?? DEFAULT)); setOpen(true) }
  function toggle(k: BoxColKey) { setDraft(d => { const n = new Set(d); if (n.has(k)) n.delete(k); else n.add(k); return n }) }
  async function save(v: BoxColKey[] | null) {
    if (v && !v.length) { toast.error('열을 하나 이상 골라 주세요'); return }
    setSaving(true)
    try {
      const r = await fetch(`/api/leagues/${leagueId}/club-settings`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...leagueHeaders }, body: JSON.stringify({ settings: { boxscore_cols: v } }) })
      if (!r.ok) { toast.error('저장하지 못했어요'); return }
      setOpen(false); toast.success('모든 회원 화면에 적용했어요 · 새로고침하면 반영'); setTimeout(() => location.reload(), 600)
    } catch { toast.error('연결이 끊겼어요') } finally { setSaving(false) }
  }

  if (!isEditMode) return null
  const btn = 'min-h-11 px-16px font-bold text-sm rounded-[var(--mm-radius-ctl)] border'
  return (
    <>
      <div className="flex justify-end">
        <button type="button" onClick={start} className="inline-flex items-center gap-4px min-h-11 px-8px text-sm font-bold"
          style={{ color: 'var(--mm-ink)' }}>
          <Columns3 size={16} aria-hidden /> 열 고르기 · 운영진
        </button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="박스스코어 열 고르기">
        <div className="space-y-16px">
          <p className="text-xs break-keep" style={{ color: 'var(--mm-muted)' }}>모든 회원 화면에 같이 적용 · 순서는 목록 순서</p>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-8px">
            {list.map(c => {
              const on = draft.has(c.key)
              return (
                <button key={c.key} type="button" aria-pressed={on} onClick={() => toggle(c.key)}
                  className="min-h-11 px-8px rounded-[var(--mm-radius-chip)] text-sm font-bold inline-flex items-center justify-center gap-4px whitespace-nowrap"
                  style={on ? { background: 'var(--mm-yellow)', color: 'var(--mm-black)' } : { background: 'var(--mm-panel-alt)', color: 'var(--mm-muted)', border: '1px solid var(--mm-rule)' }}>
                  {on && <Check size={14} aria-hidden />}{c.label}
                </button>
              )
            })}
          </div>
          <div className="grid grid-cols-2 gap-8px">
            <button type="button" disabled={saving} className={`${btn} disabled:opacity-50`} style={{ borderColor: 'var(--mm-rule)', color: 'var(--mm-ink)' }}
              onClick={() => save(null)}>처음대로</button>
            <button type="button" disabled={saving} className={`${btn} disabled:opacity-50`} style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderColor: 'var(--mm-yellow)' }}
              onClick={() => save(picked)}>모든 회원에게 저장</button>
          </div>
        </div>
      </Sheet>
    </>
  )
}
