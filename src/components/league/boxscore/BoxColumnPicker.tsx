'use client'
// 박스스코어 열 고르기(2026-12-25 운영진 「광고 리포트처럼 열을 고르게」)
//   회원 = 이 기기에만 저장 · 운영진 = 「회원 모두의 기본으로」도 저장(동호회 설정 boxscore_cols).
import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Columns3 } from 'lucide-react'
import Sheet from '@/components/league/ui/Sheet'
import { useClub } from '@/contexts/ClubContext'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { BOX_COLS, type BoxColKey } from '@/lib/boxscore/columns'
import { useBoxColumns, writeDeviceCols } from '@/lib/boxscore/useBoxColumns'

const DEFAULT: BoxColKey[] = ['pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'fg', 'fg3', 'ft']

export default function BoxColumnPicker({ leagueId }: { leagueId: string }) {
  const { cols, device, club } = useBoxColumns()
  const { settings } = useClub()
  const { isEditMode, leagueHeaders } = useLeagueEditMode()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Set<BoxColKey>>(new Set())
  const [saving, setSaving] = useState(false)
  const list = BOX_COLS.filter(c => c.key !== 'pf' || settings.record_fouls)
  const picked = BOX_COLS.map(c => c.key).filter(k => draft.has(k))

  function start() { setDraft(new Set(cols ?? DEFAULT)); setOpen(true) }
  function toggle(k: BoxColKey) { setDraft(d => { const n = new Set(d); if (n.has(k)) n.delete(k); else n.add(k); return n }) }
  function apply() {
    if (!picked.length) { toast.error('열을 하나 이상 골라 주세요'); return }
    writeDeviceCols(picked); setOpen(false); toast.success('이 기기에 저장했어요')
  }
  async function saveForAll() {
    if (!picked.length) { toast.error('열을 하나 이상 골라 주세요'); return }
    setSaving(true)
    try {
      const r = await fetch(`/api/leagues/${leagueId}/club-settings`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...leagueHeaders }, body: JSON.stringify({ settings: { boxscore_cols: picked } }) })
      if (!r.ok) { toast.error('저장하지 못했어요'); return }
      writeDeviceCols(null); setOpen(false); toast.success('회원 모두의 기본 열로 저장했어요 · 새로 열면 반영')
    } catch { toast.error('연결이 끊겼어요') } finally { setSaving(false) }
  }

  const btn = 'min-h-11 px-16px font-bold text-sm rounded-[var(--mm-radius-ctl)] border'
  return (
    <>
      <div className="flex justify-end">
        <button type="button" onClick={start} className="inline-flex items-center gap-4px min-h-11 px-8px text-sm font-bold"
          style={{ color: 'var(--mm-ink)' }}>
          <Columns3 size={16} aria-hidden /> 열 고르기{device ? ' · 내 설정' : ''}
        </button>
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title="박스스코어 열 고르기">
        <div className="space-y-16px">
          <p className="text-xs break-keep" style={{ color: 'var(--mm-muted)' }}>고른 순서가 아니라 아래 순서대로 보여요</p>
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
            <button type="button" className={btn} style={{ borderColor: 'var(--mm-rule)', color: 'var(--mm-ink)' }}
              onClick={() => { writeDeviceCols(null); setOpen(false); toast.success(club ? '동호회 기본 열로 돌렸어요' : '처음 열로 돌렸어요') }}>처음대로</button>
            <button type="button" className={btn} style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderColor: 'var(--mm-yellow)' }} onClick={apply}>이 기기에 적용</button>
          </div>
          {isEditMode && (
            <button type="button" disabled={saving} onClick={saveForAll} className={`${btn} w-full disabled:opacity-50`}
              style={{ borderColor: 'var(--mm-ink)', color: 'var(--mm-ink)' }}>운영진 · 회원 모두의 기본으로 저장</button>
          )}
        </div>
      </Sheet>
    </>
  )
}
