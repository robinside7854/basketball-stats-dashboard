'use client'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useEditMode } from '@/contexts/EditModeContext'
import type { Tournament, Player } from '@/types/database'

interface Props { tournament: Tournament | null; teamType?: string; org?: string; onClose: () => void; onSaved: () => void }

export default function TournamentForm({ tournament, teamType, org, onClose, onSaved }: Props) {
  const [form, setForm] = useState({
    name: tournament?.name ?? '',
    year: tournament?.year ?? new Date().getFullYear(),
    type: tournament?.type ?? 'regular',
    description: tournament?.description ?? '',
  })
  const [allPlayers, setAllPlayers] = useState<Player[]>([])
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([])
  const { teamHeaders } = useEditMode()

  useEffect(() => {
    const teamParam = teamType ? `?team=${teamType}` : ''
    fetch(`/api/players${teamParam}`).then(r => r.json()).then((data: Player[]) => {
      setAllPlayers(data.filter(p => p.is_active))
    })
    if (tournament) {
      fetch(`/api/tournament-players?tournamentId=${tournament.id}`)
        .then(r => r.json())
        .then(data => setSelectedPlayerIds(data.player_ids || []))
    }
  }, [tournament])

  const togglePlayer = (id: string) => {
    setSelectedPlayerIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    )
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    let url = tournament ? `/api/tournaments/${tournament.id}` : '/api/tournaments'
    if (!tournament && teamType) {
      const params = new URLSearchParams({ team: teamType, org: org ?? 'paranalgae' })
      url += `?${params}`
    }
    const method = tournament ? 'PUT' : 'POST'
    const body = form
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...teamHeaders }, body: JSON.stringify(body) })
    if (!res.ok) { toast.error('대회 저장 실패'); return }
    const saved = await res.json()
    const tId = saved.id ?? tournament?.id
    // 선수 목록 저장
    const r2 = await fetch('/api/tournament-players', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...teamHeaders },
      body: JSON.stringify({ tournament_id: tId, player_ids: selectedPlayerIds }),
    })
    if (!r2.ok) {
      const err = await r2.json()
      toast.error(`참석 선수 저장 실패: ${err.error ?? '알 수 없는 오류'}`)
      return
    }
    onSaved()
  }

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="bg-[var(--mm-panel)] border-[var(--mm-rule)] text-[var(--mm-ink)] max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{tournament ? '대회 수정' : '대회 추가'}</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-16px">
          <div>
            <label className="text-sm text-[var(--mm-muted)] mb-4px block">대회명 *</label>
            <Input
              value={form.name}
              onChange={e => {
                const name = e.target.value
                const yearMatch = name.match(/20[1-9]\d/)
                setForm(p => ({
                  ...p,
                  name,
                  ...(yearMatch ? { year: parseInt(yearMatch[0]) } : {}),
                }))
              }}
              required
              className="bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)]"
              placeholder="제 9회 광명평화동굴배 전국농구대회 2026"
            />
            <p className="text-xs text-[var(--mm-muted)] mt-4px">이름에 연도(예: 2026) 포함 시 연도 자동 입력</p>
          </div>
          <div className="grid grid-cols-2 gap-16px">
            <div>
              <label className="text-sm text-[var(--mm-muted)] mb-4px block">연도 *</label>
              <Input type="number" value={form.year} onChange={e => setForm(p => ({ ...p, year: Number(e.target.value) }))} required className="bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)]" />
            </div>
            <div>
              <label className="text-sm text-[var(--mm-muted)] mb-4px block">대회 유형</label>
              <Select value={form.type} onValueChange={v => setForm(p => ({ ...p, type: v as typeof form.type }))}>
                <SelectTrigger className="bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)]"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)]">
                  <SelectItem value="pro">선출부</SelectItem>
                  <SelectItem value="amateur">비선출부</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <label className="text-sm text-[var(--mm-muted)] mb-4px block">설명</label>
            <Input value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} className="bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)]" />
          </div>

          {/* 참석 선수 선택 */}
          {allPlayers.length > 0 && (
            <div>
              <label className="text-sm text-[var(--mm-muted)] mb-8px block">
                참석 선수 <span className="text-[var(--mm-yellow-strong)]">({selectedPlayerIds.length}명 선택)</span>
              </label>
              <div className="grid grid-cols-3 gap-8px max-h-48 overflow-y-auto pr-4px">
                {allPlayers.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePlayer(p.id)}
                    className={`py-1.5 px-2 rounded-lg text-xs font-medium transition-colors text-left cursor-pointer ${
                      selectedPlayerIds.includes(p.id)
                        ? 'bg-[var(--mm-yellow)] text-[var(--mm-black)]'
                        : 'bg-[var(--mm-panel-alt)] text-[var(--mm-ink-soft)] hover:bg-[var(--mm-rule)]'
                    }`}
                  >
                    <span className="font-bold">{p.number}</span> {p.name}
                  </button>
                ))}
              </div>
              <p className="text-xs text-[var(--mm-muted)] mt-4px">선택하지 않으면 전체 선수가 경기 기록에 표시됩니다</p>
            </div>
          )}

          <div className="flex justify-end gap-8px pt-8px">
            <Button type="button" variant="outline" onClick={onClose} className="border-[var(--mm-rule)] text-[var(--mm-ink-soft)] cursor-pointer">취소</Button>
            <Button type="submit" className="bg-[var(--mm-ink)] text-[var(--mm-panel)] hover:opacity-90 cursor-pointer">저장</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
