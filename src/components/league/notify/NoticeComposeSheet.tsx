'use client'
// 운영진 → 회원 알림 쓰기 창 (2026-12-08 운영진) — 설정 「회원」 칸 머리의 「알림 보내기」.
//   받는 사람 = 전체 또는 이름 골라서 · 제목(필수) · 내용. 알림함에 남고, 폰 알림을 켠 회원 기기로 간다.
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import { Check } from 'lucide-react'
import Sheet from '@/components/league/ui/Sheet'

export default function NoticeComposeSheet({ leagueId, open, onClose, members }: {
  leagueId: string
  open: boolean
  onClose: () => void
  members: { id: string; name: string }[]
}) {
  const [all, setAll] = useState(true)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const shown = useMemo(() => {
    const t = q.replace(/\s/g, '')
    return [...members].sort((a, b) => a.name.localeCompare(b.name, 'ko')).filter(m => !t || m.name.replace(/\s/g, '').includes(t))
  }, [members, q])
  const count = all ? members.length : picked.size

  async function send() {
    if (!title.trim()) { toast.error('제목을 적어 주세요'); return }
    if (count === 0) { toast.error('받을 회원을 골라 주세요'); return }
    if (!confirm(`${all ? '회원 전체' : `${picked.size}명`}에게 보낼까요?`)) return
    setBusy(true)
    track('settings_click', { what: 'notice_send' })
    try {
      const res = await fetch(`/api/leagues/${leagueId}/notices/admin`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: all ? 'all' : [...picked], title: title.trim(), body: body.trim() }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(j.error ?? '보내지 못했어요'); return }
      toast.success(`${j.sent}명에게 보냄 · 폰 알림 ${j.pushed}대`)
      setTitle(''); setBody(''); setPicked(new Set()); setAll(true)
      onClose()
    } finally { setBusy(false) }
  }

  const input = 'w-full mt-4px px-3 min-h-11 text-sm border rounded-[var(--mm-radius-ctl)]'
  const seg = (on: boolean) => ({
    background: on ? 'var(--mm-ink)' : 'var(--mm-panel)', color: on ? 'var(--mm-panel)' : 'var(--mm-ink)',
    border: `1px solid ${on ? 'var(--mm-ink)' : 'var(--mm-rule)'}`,
  })
  return (
    <Sheet open={open} onClose={onClose} title="회원에게 알림" width="md">
      <div className="space-y-16px break-keep">
        <div>
          <div className="text-xs font-bold mb-4px" style={{ color: 'var(--mm-muted)' }}>받는 사람</div>
          <div className="mm-seg mm-seg-full gap-8px">
            <button type="button" onClick={() => setAll(true)} className="mm-press min-h-11 px-3 text-sm font-bold rounded-[var(--mm-radius-ctl)]" style={seg(all)}>전체 {members.length}명</button>
            <button type="button" onClick={() => setAll(false)} className="mm-press min-h-11 px-3 text-sm font-bold rounded-[var(--mm-radius-ctl)]" style={seg(!all)}>골라서{!all && picked.size > 0 ? ` ${picked.size}명` : ''}</button>
          </div>
          {!all && (
            <div className="mt-8px">
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="이름 찾기" aria-label="이름 찾기" className={input} style={{ borderColor: 'var(--mm-rule)', color: 'var(--mm-ink)', background: 'var(--mm-panel)' }} />
              <div className="flex flex-wrap gap-8px mt-8px max-h-48 overflow-y-auto">
                {shown.map(m => {
                  const on = picked.has(m.id)
                  return (
                    <button key={m.id} type="button" aria-pressed={on}
                      onClick={() => setPicked(s => { const n = new Set(s); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n })}
                      className="mm-press inline-flex items-center gap-1 min-h-11 px-3 text-sm font-bold whitespace-nowrap rounded-[var(--mm-radius-chip)]" style={seg(on)}>
                      {on && <Check size={14} aria-hidden />}{m.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
        <label className="block text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>
          제목
          <input value={title} onChange={e => setTitle(e.target.value)} maxLength={60} placeholder="예: 이번 주 체육관 변경" className={input} style={{ borderColor: 'var(--mm-rule)', color: 'var(--mm-ink)', background: 'var(--mm-panel)' }} />
        </label>
        <label className="block text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>
          내용
          <textarea value={body} onChange={e => setBody(e.target.value)} maxLength={500} rows={4} className={`${input} py-2`} style={{ borderColor: 'var(--mm-rule)', color: 'var(--mm-ink)', background: 'var(--mm-panel)' }} />
        </label>
        <p className="text-xs" style={{ color: 'var(--mm-muted)' }}>알림함에 남고, 폰 알림을 켠 회원 폰에도 떠요.</p>
        <button type="button" disabled={busy} onClick={send} className="mm-press w-full min-h-12 font-black rounded-[var(--mm-radius-ctl)] disabled:opacity-60" style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>
          {busy ? '보내는 중' : `${count}명에게 보내기`}
        </button>
      </div>
    </Sheet>
  )
}
