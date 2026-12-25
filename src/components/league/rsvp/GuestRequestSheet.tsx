'use client'
// 게스트 신청 창 (2026-11-09 운영진) — 게스트는 대시보드 명단에 없는 사람이라, 부르는 회원이 직접 이름·나이·포지션·키를 넣는다.
//   제출하면 이번 주 「참」으로 대기명단에 들어가고, 팀 배치는 어드민이 한다. 게스트비는 같은 통장으로.
import { useState } from 'react'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import Sheet from '@/components/league/ui/Sheet'
import { guestLine, type RsvpRes } from './rsvpTypes'
import { POSITION_GROUPS } from '@/lib/league/positionGroup'

// 리그 포지션은 가드·포워드·센터 세 가지(positionGroup.ts) — 저장값 G·F·C
const POSITIONS = POSITION_GROUPS
const INPUT = 'mt-4px w-full min-h-11 px-3 border border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)] text-base'

export default function GuestRequestSheet({ leagueId, open, onClose, onDone, pool = [], guestPrice = null, myBalance = null }: { leagueId: string; open: boolean; onClose: () => void; onDone: () => void; pool?: NonNullable<RsvpRes['guest_pool']>; guestPrice?: number | null; myBalance?: number | null }) {
  const [name, setName] = useState('')
  const [age, setAge] = useState('')
  const [height, setHeight] = useState('')
  const [pos, setPos] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  // 게스트비 — 통장 입금 / 내 포인트(배치될 때 빠짐 · 2026-11-09 운영진)
  const [pay, setPay] = useState<'bank' | 'points'>('bank')
  const pointsOk = guestPrice != null && guestPrice > 0

  // 지난 게스트 다시 부르기 — 한 번 팀에 배치된 내 게스트(2026-11-09 운영진)
  async function again(id: string, nm: string) {
    track('rsvp_click', { what: 'guest_again_self' })
    setBusy(true)
    try {
      const res = await fetch(`/api/leagues/${leagueId}/rsvp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'guest_again', guestId: id, pay }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(j.error ?? '신청하지 못했어요'); return }
      toast.success(`${nm} 님을 이번 주 게스트로 다시 신청했어요`)
      onDone(); onClose()
    } finally { setBusy(false) }
  }

  async function submit() {
    track('rsvp_click', { what: 'guest_submit' })
    if (!name.trim()) { toast.error('이름을 적어 주세요'); return }
    if (!age) { toast.error('나이를 적어 주세요'); return }
    if (pos.length === 0) { toast.error('포지션을 하나 이상 골라 주세요'); return }
    setBusy(true)
    try {
      const res = await fetch(`/api/leagues/${leagueId}/rsvp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'guest', name: name.trim(), age: Number(age), height_cm: height ? Number(height) : null, position: pos, pay }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(j.error ?? '신청하지 못했어요'); return }
      toast.success(`${name.trim()} 님을 게스트로 신청했어요 — 어드민이 팀을 정해요`)
      setName(''); setAge(''); setHeight(''); setPos([])
      onDone(); onClose()
    } finally { setBusy(false) }
  }

  return (
    <Sheet open={open} onClose={onClose} title="게스트 신청" width="sm">
      <div className="space-y-16px">
        {pointsOk && (
          <div>
            <div className="text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>게스트비 {guestPrice!.toLocaleString()}원은</div>
            <div className="mt-4px grid grid-cols-2 gap-8px" role="radiogroup" aria-label="게스트비 내는 방법">
              {([['bank', '통장 입금', '같은 통장으로 보내요'], ['points', '내 포인트', myBalance != null ? `배치될 때 빠져요 · 잔액 ${myBalance.toLocaleString()}P` : '배치될 때 빠져요']] as const).map(([k, t, sub]) => (
                <button key={k} type="button" role="radio" aria-checked={pay === k} onClick={() => setPay(k)}
                  className="mm-press p-2.5 text-left border"
                  style={{ borderColor: pay === k ? 'var(--mm-ink)' : 'var(--mm-rule)', background: pay === k ? 'var(--mm-yellow)' : 'var(--mm-panel)', color: pay === k ? 'var(--mm-black)' : 'var(--mm-ink)', borderRadius: 'var(--mm-radius-ctl)' }}>
                  <span className="block text-sm font-black">{t}</span>
                  <span className="block text-xs" style={{ opacity: 0.75 }}>{sub}</span>
                </button>
              ))}
            </div>
            {pay === 'points' && myBalance != null && myBalance < guestPrice! && (
              <p className="text-xs font-bold mt-4px" style={{ color: 'var(--mm-live-bg)' }}>포인트 부족. 배치 전 충전 필요.</p>
            )}
          </div>
        )}
        {pool.length > 0 && (
          <div>
            <div className="text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>지난번 게스트 다시 부르기</div>
            <ul className="mt-4px space-y-8px">
              {pool.map(g => (
                <li key={g.player_id} className="flex items-center justify-between gap-8px pl-16px pr-4px py-4px" style={{ background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-ctl)' }}>
                  <span className="text-sm min-w-0" style={{ color: 'var(--mm-ink)' }}>{guestLine(g)}</span>
                  <button type="button" disabled={busy} onClick={() => again(g.player_id, g.name)}
                    className="mm-press shrink-0 min-h-11 px-3 text-sm font-black disabled:opacity-50"
                    style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}>
                    다시 신청
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-16px text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>새 게스트</div>
          </div>
        )}
        <div className="text-sm break-keep" style={{ color: 'var(--mm-ink-soft)' }}><p>게스트 정보 입력.</p><p>대기명단 등록 후 운영진이 팀 배치.</p>{pay === 'bank' && <p>게스트비는 같은 통장으로.</p>}</div>
        <label className="block text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>이름
          <input value={name} onChange={e => setName(e.target.value)} maxLength={30} className={INPUT} placeholder="예: 홍길동" />
        </label>
        <div className="grid grid-cols-2 gap-8px">
          <label className="block text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>나이
            <input inputMode="numeric" value={age} onChange={e => setAge(e.target.value.replace(/[^\d]/g, '').slice(0, 2))} className={INPUT} placeholder="예: 32" />
          </label>
          <label className="block text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>키(cm · 선택)
            <input inputMode="numeric" value={height} onChange={e => setHeight(e.target.value.replace(/[^\d]/g, '').slice(0, 3))} className={INPUT} placeholder="예: 180" />
          </label>
        </div>
        <div>
          <div className="text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>포지션 (여러 개 가능)</div>
          <div className="mt-4px mm-seg gap-8px">
            {POSITIONS.map(({ code: p, label }) => {
              const on = pos.includes(p)
              return (
                <button key={p} type="button" aria-pressed={on} onClick={() => setPos(v => on ? v.filter(x => x !== p) : [...v, p])}
                  className="mm-press min-h-11 min-w-12 px-3 text-sm font-black border"
                  style={{ borderColor: on ? 'var(--mm-ink)' : 'var(--mm-rule)', background: on ? 'var(--mm-yellow)' : 'var(--mm-panel)', color: on ? 'var(--mm-black)' : 'var(--mm-ink)' }}>
                  {label}
                </button>
              )
            })}
          </div>
        </div>
        <button type="button" disabled={busy} onClick={submit} className="mm-press w-full min-h-12 font-black disabled:opacity-50"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)' }}>
          {busy ? '보내는 중' : '게스트 신청하기'}
        </button>
      </div>
    </Sheet>
  )
}
