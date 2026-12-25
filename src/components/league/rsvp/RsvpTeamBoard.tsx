'use client'
// 팀별 참가 현황 (2026-11-09 운영진 — 매주 단톡방 공지 캡처처럼 「색 점 · 팀명 · 인원 · 이름 · 포지션」)
//   · 색 점 = 그 달 유니폼 색(안 고르면 노랑 기본). 어드민은 점을 눌러 노랑·흰색·검정을 고른다(PUT /month-uniforms).
//   · 정규는 「참」이면 이번 달 팀에 자동으로 들어간다. 비정규·게스트는 **대기명단**에 모이고,
//     어드민이 이름을 **끌어서 팀 카드에 놓아** 배치한다(각 팀 수요에 맞춰 — 자동으로 채우지 않는다, 운영진).
//     팀 → 대기명단으로 끌면 배치를 푼다(비정규 티켓을 썼으면 돌려줄지 묻는다). 팀 → 다른 팀도 된다.
//   · 끌기는 마우스(PC)용이다. 폰에서는 /rsvp 아래 목록의 팀 고르기로 같은 일을 한다.
//   · 팀 카드에는 이번 달 그 팀 정규 멤버가 **늘 보인다**(2026-11-09 운영진 — 답을 했는지 모르겠다):
//     ✓ 참(맨 위) · ? 아직 답 안 함 · ✕ 불참. 게스트는 「이름(나이) / 포지션 / 신장」.
import { useRef, useState, type DragEvent } from 'react'
import { teamChipName } from '@/lib/league/teamShortName'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import { GripVertical, Check, X, HelpCircle, Crown, Ticket, CheckCircle2, ArrowLeftRight, Coins, Banknote, CalendarCheck, Flame, BellRing } from 'lucide-react'
import { positionShortOf } from '@/lib/league/positionGroup'
import Sheet from '@/components/league/ui/Sheet'
import { SegBoard } from '@/components/league/ui/SegBoard'
import { UNIFORM_FILL, UNIFORM_NAME, KIND_LABEL, guestLine, type RsvpEntryView, type RsvpRes } from './rsvpTypes'

type Team = NonNullable<RsvpRes['teams']>[number]
type Uni = keyof typeof UNIFORM_FILL
const WAIT = '__wait__'

/** 회원 화면 줄 오른쪽 — 이번 분기 출석률(달력 아이콘) + 3주 이상이면 연속 참석(불꽃 아이콘). 단톡방 공유 그림에는 넣지 않는다(2026-12-06 운영진) */
export type RsvpAttendance = { rate: number; gp: number; total: number; streak: number }
function AttBadge({ a }: { a?: RsvpAttendance }) {
  if (!a || a.total <= 0) return null
  const pct = Math.round(a.rate * 100)
  return (
    <span className="ml-auto inline-flex items-center gap-8px self-center shrink-0 text-[12px] font-bold tabular-nums whitespace-nowrap"
      aria-label={`이번 분기 출석 ${a.gp}/${a.total}일${a.streak >= 3 ? ` · ${a.streak}주 연속 참석` : ''}`}>
      {a.streak >= 3 && (
        <span aria-hidden className="inline-flex items-center gap-4px" style={{ color: 'var(--mm-ink)' }}>
          <Flame size={13} strokeWidth={2.5} style={{ color: 'var(--mm-yellow-strong)' }} />{a.streak}
        </span>
      )}
      <span aria-hidden className="inline-flex items-center gap-4px" style={{ color: 'var(--mm-muted)' }}>
        <CalendarCheck size={13} strokeWidth={2.25} />{pct}%
      </span>
    </span>
  )
}

function Dot({ uniform, size = 22 }: { uniform: Uni | null; size?: number }) {
  return (
    <span aria-hidden className="inline-block rounded-full shrink-0"
      style={{ width: size, height: size, background: UNIFORM_FILL[uniform ?? 'yellow'], boxShadow: 'inset 0 0 0 1.5px var(--mm-rule)' }} />
  )
}

export default function RsvpTeamBoard({
  leagueId, gameDate, teams, yes, admin, onChanged, compact = false, entries = [], myGuestIds = [], canCancelGuests = false, adminVote = false, closed = false, attendance,
}: {
  /** 회원 화면에만 — 이번 분기 출석·연속 참석(선수 id → 값) */
  attendance?: Map<string, RsvpAttendance>
  /** 신청 기간 끝(경기일) — 팀 카드에 「참」인 사람만(정규의 ? / ✕ 줄은 숨김, 2026-11-11 운영진 「누가 참여했는지가 중요」) */
  closed?: boolean
  leagueId: string
  gameDate: string
  teams: Team[]
  yes: RsvpEntryView[]
  admin: boolean
  onChanged: () => void
  compact?: boolean
  /** 전체 신청(참·불) — 정규 멤버의 ? / ✕ 판정용 */
  entries?: RsvpEntryView[]
  /** 내가 부른 게스트 — 「취소」 버튼 */
  myGuestIds?: string[]
  canCancelGuests?: boolean
  /** 어드민 원클릭 V/X — 정규 선수 줄 옆에서 참·불을 바로 바꾼다(참가 명단 화면, 2026-11-09 운영진) */
  adminVote?: boolean
}) {
  const [picking, setPicking] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [placeFor, setPlaceFor] = useState<RsvpEntryView | null>(null)
  // 티켓 되돌리기 물음(2026-12-02 운영진) — 「확인/취소」 창이 헷갈려 두 단추 창으로. 창을 닫으면 아무것도 안 한다(null).
  const [ticketAsk, setTicketAsk] = useState<{ name: string; resolve: (v: boolean | null) => void } | null>(null)
  const askReturnTicket = (name: string) => new Promise<boolean | null>(resolve => setTicketAsk({ name, resolve }))
  const answerTicket = (v: boolean | null) => { ticketAsk?.resolve(v); setTicketAsk(null) }
  const waiting = yes.filter(e => !e.placed_team_id)
  // 폰(판 폭 40rem 아래) 팀 카드 = 가로로 한 장씩 넘기기(2026-12-17 운영진 — 세 장이 세로로 쌓여 길었다).
  //   한 장 = 판 폭 전체 · 손을 떼면 늘 한 장 단위로 멈춘다(snap-mandatory + snap-stop always) — 반쯤 걸친 채 서지 않게.
  const slider = useRef<HTMLDivElement>(null)
  const [slide, setSlide] = useState(0)
  function onSlide() {
    const el = slider.current; if (!el) return
    const kids = [...el.children] as HTMLElement[]
    let best = 0, dist = Infinity
    kids.forEach((k, i) => { const d = Math.abs(k.offsetLeft - el.offsetLeft - el.scrollLeft); if (d < dist) { dist = d; best = i } })
    if (best !== slide) setSlide(best)
  }
  function goSlide(i: number) {
    const el = slider.current; const k = el?.children[i] as HTMLElement | undefined
    if (!el || !k) return
    const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: k.offsetLeft - el.offsetLeft, behavior: reduce ? 'auto' : 'smooth' })
  }

  async function setUniform(teamId: string, uniform: Uni | null) {
    track('rsvp_click', { what: 'uniform' })
    setPicking(null)
    const res = await fetch(`/api/leagues/${leagueId}/month-uniforms`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ month: `${gameDate.slice(0, 7)}-01`, team_id: teamId, uniform }),
    })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) { toast.error(j.error ?? '유니폼 색을 저장하지 못했어요'); return }
    toast.success(uniform ? `${UNIFORM_NAME[uniform]} 유니폼으로 정했어요` : '유니폼 색 지정을 풀었어요(기본 노랑)')
    onChanged()
  }

  async function move(e: RsvpEntryView, target: string | null) {
    track('rsvp_click', { what: target ? 'place' : 'unplace' })
    if ((e.placed_team_id ?? null) === target) return
    let returnTicket = false
    if (!target && e.ticket_used) {
      const r = await askReturnTicket(e.name)
      if (r === null) return
      returnTicket = r
    }
    if (target && e.kind === 'non_regular' && !e.ticket_used && !confirm(`${e.name} 님을 배치하면 비정규 티켓 1장이 빠져요. 계속할까요?`)) return
    setBusy(true)
    try {
      const res = await fetch(`/api/leagues/${leagueId}/rsvp/admin`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'place', date: gameDate, playerId: e.player_id, teamId: target, returnTicket }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(j.error ?? '배치하지 못했어요'); return }
      toast.success(j.ticket ?? (target ? `${e.name} 님을 ${teams.find(t => t.id === target)?.name ?? ''}팀에 배치했어요` : `${e.name} 님을 대기명단으로 옮겼어요`))
      onChanged()
    } finally { setBusy(false) }
  }

  async function cancelGuest(e: RsvpEntryView) {
    track('rsvp_click', { what: 'guest_cancel' })
    if (!confirm(`${e.name} 님 게스트 신청을 취소할까요?`)) return
    setBusy(true)
    try {
      const res = await fetch(`/api/leagues/${leagueId}/rsvp?guestId=${e.player_id}`, { method: 'DELETE' })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(j.error ?? '취소하지 못했어요'); return }
      toast.success('게스트 신청을 취소했어요')
      onChanged()
    } finally { setBusy(false) }
  }

  // 어드민 「취소」 — 비정규·게스트의 이번 주 참가를 뺀다(2026-11-09 운영진).
  //   비정규 = 「불」로 바꿈(티켓을 쓴 배치면 먼저 배치를 풀고 티켓 돌려줄지 묻는다) · 게스트 = 그 주 신청을 지움(다음에 「다시 넣기」로 부를 수 있다).
  async function adminCancel(e: RsvpEntryView) {
    track('rsvp_click', { what: 'admin_cancel' })
    if (!confirm(`${e.name} 님의 이번 주 참가를 취소할까요?`)) return
    setBusy(true)
    try {
      const post = (body: Record<string, unknown>) => fetch(`/api/leagues/${leagueId}/rsvp/admin`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: gameDate, playerId: e.player_id, ...body }),
      }).then(async r => ({ ok: r.ok, j: await r.json().catch(() => ({})) }))
      if (e.kind !== 'guest' && e.placed_team_id && e.ticket_used) {
        const returnTicket = await askReturnTicket(e.name)
        if (returnTicket === null) return
        const r1 = await post({ action: 'place', teamId: null, returnTicket })
        if (!r1.ok) { toast.error(r1.j.error ?? '배치를 풀지 못했어요'); return }
      }
      const r2 = await post({ action: 'set_answer', answer: 'no' })
      if (!r2.ok) { toast.error(r2.j.error ?? '취소하지 못했어요'); return }
      toast.success(`${e.name} 님 참가를 취소했어요`)
      onChanged()
    } finally { setBusy(false) }
  }

  const answerOf = new Map(entries.map(x => [x.player_id, x.answer]))

  async function vote(pid: string, name: string, answer: 'yes' | 'no') {
    track('rsvp_click', { what: answer === 'yes' ? 'vote_v' : 'vote_x' })
    if (answerOf.get(pid) === answer) return
    setBusy(true)
    try {
      const res = await fetch(`/api/leagues/${leagueId}/rsvp/admin`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_answer', date: gameDate, playerId: pid, answer }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(j.error ?? '바꾸지 못했어요'); return }
      toast.success(`${name} 님 ${answer === 'yes' ? '참' : '불참'}으로 바꿨어요`)
      onChanged()
    } finally { setBusy(false) }
  }

  async function toggleGuestPaid(m: RsvpEntryView) {
    track('rsvp_click', { what: 'guest_paid' })
    setBusy(true)
    try {
      const res = await fetch(`/api/leagues/${leagueId}/rsvp/admin`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'guest_paid', date: gameDate, playerId: m.player_id, paid: !m.guest_paid }),
      })
      if (!res.ok) { toast.error('바꾸지 못했어요'); return }
      onChanged()
    } finally { setBusy(false) }
  }

  // 정규 줄 옆 V / X — 지금 답이 칠해져 있다
  const Vote = ({ pid, name }: { pid: string; name: string }) => {
    if (!admin || !adminVote) return null
    const cur = answerOf.get(pid)
    const btn = (a: 'yes' | 'no') => (
      <button type="button" disabled={busy} onClick={() => vote(pid, name, a)} aria-label={`${name} ${a === 'yes' ? '참' : '불참'}`} aria-pressed={cur === a}
        className="mm-press inline-flex items-center justify-center w-7 h-7 border text-xs font-black disabled:opacity-50"
        style={{
          // 고르지 않은 쪽도 V = 초록 · X = 빨강 아이콘(바탕은 비움) — 2026-11-09 운영진
          borderColor: cur === a ? (a === 'yes' ? '#047857' : 'var(--mm-live-bg)') : (a === 'yes' ? '#04785766' : 'color-mix(in srgb, var(--mm-live-bg) 40%, transparent)'),
          background: cur === a ? (a === 'yes' ? '#047857' : 'var(--mm-live-bg)') : 'var(--mm-panel)',
          color: cur === a ? '#fff' : (a === 'yes' ? '#047857' : 'var(--mm-live-bg)'),
          borderRadius: 'var(--mm-radius-chip)',
        }}>
        {a === 'yes' ? <Check size={14} aria-hidden /> : <X size={14} aria-hidden />}
      </button>
    )
    return <span className="ml-auto inline-flex gap-4px self-center">{btn('yes')}{btn('no')}</span>
  }

  // 게스트를 부른 회원 — 「김로빈 초대」 → 「김로빈 게스트」
  const inviter = (m: RsvpEntryView) => m.answered_by && m.answered_by.endsWith(' 초대') ? m.answered_by.slice(0, -3) : null

  const dropProps = (key: string) => admin ? {
    onDragOver: (ev: DragEvent) => { ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; if (over !== key) setOver(key) },
    onDragLeave: () => setOver(o => (o === key ? null : o)),
    onDrop: (ev: DragEvent) => {
      ev.preventDefault(); setOver(null)
      const pid = ev.dataTransfer.getData('text/plain')
      const e = yes.find(x => x.player_id === pid)
      if (e && !busy) void move(e, key === WAIT ? null : key)
    },
  } : {}

  const card = 'p-16px lg:p-24px min-w-0 transition-colors'
  const cardStyle = (key: string, dashed = false) => ({
    background: over === key ? 'var(--mm-yellow-soft)' : 'var(--mm-panel)',
    border: `${over === key ? 2 : 1}px ${dashed ? 'dashed' : 'solid'} ${over === key ? 'var(--mm-yellow-strong)' : 'var(--mm-rule)'}`,
    borderRadius: 'var(--mm-radius-card)',
  })

  const Mark = ({ kind }: { kind: 'yes' | 'unknown' | 'no' }) => kind === 'yes'
    ? <Check size={14} aria-label="참" className="self-center shrink-0" style={{ color: '#047857' }} />
    : kind === 'no'
      ? <X size={14} aria-label="불참" className="self-center shrink-0" style={{ color: 'var(--mm-live-bg)' }} />
      : <HelpCircle size={14} aria-label="아직 답 안 함" className="self-center shrink-0" style={{ color: 'var(--mm-muted)' }} />

  // 비정규 표시 — 월렛의 비정규 티켓과 같은 노란 표(2026-11-10 운영진 「아이콘으로 표시」)
  const NonRegularMark = () => (
    <span className="inline-flex items-center justify-center w-6 h-[18px] self-center shrink-0" title="비정규" aria-label="비정규"
      style={{ background: 'var(--mm-yellow)', border: '1px solid var(--mm-black)', borderRadius: 4, color: 'var(--mm-black)' }}>
      <Ticket size={12} strokeWidth={2.5} aria-hidden />
    </span>
  )

  // 팀장 왕관 — 홈 「이번 달 우리 팀」과 같은 모양(노란 동그라미)
  const CrownMark = () => (
    <span className="inline-flex items-center justify-center w-5 h-5 rounded-full self-center shrink-0" title="팀장"
      style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>
      <Crown size={12} strokeWidth={2.5} aria-label="팀장" />
    </span>
  )

  // 폰·태블릿(끌기가 안 되는 화면)용 팀 고르기 — 비정규·게스트 줄에만(2026-11-09 운영진 「폰에서도 배치」)
  // 팀에 배치된 줄은 ⇄ 아이콘만(2026-12-03 운영진 — 고르기 칸이 줄을 넘겼다). 대기명단은 「대기명단 ▾」 그대로.
  // 고르기 상자 대신 단추 → 팀 단추 창(2026-12-08 운영진 「드롭다운 지양」).
  const MobilePlace = ({ m }: { m: RsvpEntryView }) => (!admin || m.kind === 'regular') ? null : m.placed_team_id ? (
    <button type="button" onClick={() => setPlaceFor(m)} disabled={busy}
      className="lg:hidden ml-auto inline-flex items-center justify-center w-9 h-9 border self-center shrink-0 cursor-pointer"
      aria-label={`${m.name} 팀 옮기기`}
      style={{ borderColor: 'var(--mm-rule)', background: 'var(--mm-panel)', color: 'var(--mm-ink-soft)', borderRadius: 'var(--mm-radius-chip)' }}>
      <ArrowLeftRight size={14} aria-hidden />
    </button>
  ) : (
    <button type="button" onClick={() => setPlaceFor(m)} disabled={busy}
      className="lg:hidden ml-auto shrink-0 min-h-9 px-2 text-xs font-bold border self-center whitespace-nowrap cursor-pointer"
      aria-label={`${m.name} 팀 배치`}
      style={{ borderColor: 'var(--mm-rule)', background: 'var(--mm-panel)', color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-ctl)' }}>
      배치
    </button>
  )

  // 게스트비 표시 — 「게스트」 칩과 같은 모양(2026-12-03 운영진 — 초록은 참석 ✓ 와 헷갈렸다).
  // 동전 = 부른 회원 포인트(배치 때 자동) · 지폐 = 통장 입금(눌러서 바꿈) · 받으면 ✓, 아직이면 흐리게.
  const guestPaidOf = (m: RsvpEntryView) => m.guest_pay === 'points' ? !!m.guest_fee_charged : !!m.guest_paid
  const PayIcons = ({ m }: { m: RsvpEntryView }) => {
    const paid = guestPaidOf(m)
    const Icon = m.guest_pay === 'points' ? Coins : Banknote
    return (
      <span className="inline-flex items-center gap-4px" style={{ opacity: paid ? 1 : 0.45 }}>
        <Icon size={13} aria-hidden />{paid && <Check size={12} strokeWidth={3} aria-hidden />}
      </span>
    )
  }
  const payTitle = (m: RsvpEntryView) => m.guest_pay === 'points'
    ? (m.guest_fee_charged ? '게스트비 받음 · 부른 회원 포인트(자동)' : '게스트비 · 팀에 배치하면 부른 회원 포인트에서 빠져요')
    : (m.guest_paid ? '게스트비 입금 확인됨 — 누르면 취소' : '게스트비 입금 확인하면 누르기')
  const chipStyle = { background: 'var(--mm-panel-alt)', color: 'var(--mm-ink-soft)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }
  // 칩 하나에 「게스트 | 게스트비」(관리 화면) — 배치된 게스트 줄을 한 줄로
  const GuestChip = ({ m }: { m: RsvpEntryView }) => {
    const inner = <>게스트{admin && <><span className="ml-4px inline-flex"><PayIcons m={m} /></span></>}</>
    const cls = 'inline-flex items-center self-center h-6 px-1 text-xs font-black whitespace-nowrap shrink-0'
    return admin && m.guest_pay !== 'points' ? (
      <button type="button" disabled={busy} onClick={() => toggleGuestPaid(m)} aria-pressed={m.guest_paid} title={payTitle(m)}
        aria-label={`${m.name} 게스트비 ${m.guest_paid ? '입금 확인됨' : '입금 미확인'}`}
        className={`mm-press ${cls} disabled:opacity-50`} style={chipStyle}>{inner}</button>
    ) : (
      <span className={cls} style={chipStyle} title={admin ? payTitle(m) : undefined}>{inner}</span>
    )
  }

  const Person = ({ m, showKind, leader = false }: { m: RsvpEntryView; showKind: boolean; leader?: boolean }) => (
    <li
      draggable={admin}
      onDragStart={admin ? (ev => { ev.dataTransfer.setData('text/plain', m.player_id); ev.dataTransfer.effectAllowed = 'move' }) : undefined}
      className={`flex items-center gap-x-4px @[18rem]:gap-x-8px ${admin ? 'cursor-grab active:cursor-grabbing select-none' : ''}`}
      title={admin ? '끌어서 다른 팀이나 대기명단에 놓기' : undefined}
      // 게스트 줄·대기명단 비정규 줄은 넘기게 둔다 — 「입금」·「포인트로 자동」·「운영진」·「취소」가 칸 밖으로 삐져나왔다(2026-11-09 · 11-11 폰 360)
    >
      {admin && <GripVertical size={14} aria-hidden className="hidden lg:@[20rem]:block self-center shrink-0" style={{ color: 'var(--mm-muted)' }} />}
      <Mark kind="yes" />
      {/* 이름·표시 묶음은 칸이 모자라면 안에서만 줄을 넘기고, 오른쪽 ✓ / ✕ 는 늘 첫 줄 끝(2026-12-03 운영진 — PC 좁은 칸에서 ✓ 가 아랫줄로 떨어졌다) */}
      <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-4px @[18rem]:gap-x-8px gap-y-4px">
      {m.kind === 'guest' && m.placed_team_id ? (
        // 팀에 배치된 게스트는 정규와 같은 모양(이름 · 포지션) + 「게스트」 표시만(2026-11-09 운영진 —
        // 나이·키는 대기명단에서 실력 가늠용이라 배치된 뒤엔 뺀다)
        <>
          <span className="text-base whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{m.name}</span>
          {positionShortOf(m.position) && <span className="text-sm" style={{ color: 'var(--mm-muted)' }}>{positionShortOf(m.position)}</span>}
          <GuestChip m={m} />
        </>
      ) : m.kind === 'guest' ? (
        // 대기명단: 「듀란트(37) / SF / 211cm · 김로빈 게스트」(2026-11-09 운영진 — 실력 가늠용)
        <span className="text-base" style={{ color: 'var(--mm-ink)' }}>
          {guestLine(m)}{inviter(m) && <span className="text-sm" style={{ color: 'var(--mm-muted)' }}> · {inviter(m)} 게스트</span>}
        </span>
      ) : (
        <>
          <span className="text-base whitespace-nowrap" style={{ color: 'var(--mm-ink)', fontWeight: leader ? 800 : undefined }}>{m.name}</span>
          {leader && <CrownMark />}
          {m.kind === 'non_regular' && <NonRegularMark />}
          {positionShortOf(m.position) && <span className="text-sm" style={{ color: 'var(--mm-muted)' }}>{positionShortOf(m.position)}</span>}
          {/* 운영진이 「대신 참 넣기」로 넣은 비정규(2026-11-11 운영진) — 본인이 누르면 기록이 「본인」.
              대기명단에서만 보인다 — 팀에 배치되면 떼어 정규와 같은 모양(2026-11-11 운영진). */}
          {m.kind === 'non_regular' && !m.placed_team_id && m.answered_by && m.answered_by !== '본인' && (
            <span className="inline-flex items-center self-center px-4px text-[12px] font-bold whitespace-nowrap" title={`${m.answered_by.startsWith('CEO') ? 'CEO' : m.answered_by.replace(/^팀 어드민 /, '')} 님이 넣었어요`}
              style={{ color: 'var(--mm-ink-soft)', border: '1px dashed var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }}>운영진</span>
          )}
        </>
      )}
      {showKind && m.kind !== 'guest' && <span className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>{KIND_LABEL[m.kind]}</span>}
      {admin && m.kind === 'guest' && !m.placed_team_id && (
        // 대기명단 게스트의 게스트비 — 「게스트」 칩과 같은 모양(배치되면 칩 안으로 들어간다)
        m.guest_pay === 'points' ? (
          <span className="inline-flex items-center self-center h-6 px-1 text-xs shrink-0" style={chipStyle} title={payTitle(m)}
            aria-label={`${m.name} ${payTitle(m)}`}><PayIcons m={m} /></span>
        ) : (
          <button type="button" disabled={busy} onClick={() => toggleGuestPaid(m)} aria-pressed={m.guest_paid} title={payTitle(m)}
            aria-label={`${m.name} 게스트비 ${m.guest_paid ? '입금 확인됨' : '입금 미확인'}`}
            className="mm-press inline-flex items-center self-center h-6 px-1 text-xs shrink-0 disabled:opacity-50" style={chipStyle}><PayIcons m={m} /></button>
        )
      )}
      {admin && m.kind === 'non_regular' && !m.placed_team_id && (
        // 티켓이 없어도 포인트가 있으면 배치 때 자동 발행(2026-11-10) — 막히는 사람만 빨갛게
        <span className="text-xs whitespace-nowrap" style={{ color: m.tickets_left > 0 || m.can_pay !== false ? 'var(--mm-muted)' : 'var(--mm-live-bg)' }}>
          {m.tickets_left > 0 ? `티켓 ${m.tickets_left}장` : m.can_pay !== false ? '' : '포인트 부족'}
        </span>
      )}
      {/* 포인트 부족이면 운영진이 그 자리에서 충전 안내를 보낸다(2026-12-08 운영진 — 알림함 + 폰 알림) */}
      {admin && m.kind === 'non_regular' && !m.placed_team_id && m.tickets_left === 0 && m.can_pay === false && (
        <SendChargeNotice leagueId={leagueId} playerId={m.player_id} name={m.name} />
      )}
      {/* 부른 회원의 「취소」 — 어드민 화면에는 어드민 「✕ 취소」가 있으니 하나만(2026-11-09 운영진 — 두 개 보이던 오류) */}
      {!admin && canCancelGuests && m.kind === 'guest' && myGuestIds.includes(m.player_id) && (
        <button type="button" disabled={busy} onClick={() => cancelGuest(m)}
          className="mm-press min-h-8 px-2 text-xs font-bold underline whitespace-nowrap" style={{ color: 'var(--mm-live-bg)' }}>취소</button>
      )}
      </span>
      {!admin && m.kind !== 'guest' && <AttBadge a={attendance?.get(m.player_id)} />}
      {m.kind === 'regular' && <Vote pid={m.player_id} name={m.name} />}
      <MobilePlace m={m} />
      {admin && m.kind !== 'regular' && m.placed_team_id && (
        // 팀에 배치된 뒤에는 정규와 같은 ✓ / ✕ 모양(2026-11-10 운영진 「배치된 이후에는 통일」) — ✓ 는 지금 상태, ✕ = 참가 취소
        <span className="lg:ml-auto inline-flex gap-4px self-center shrink-0">
          <span aria-label={`${m.name} 참`} className="inline-flex items-center justify-center w-7 h-7 border"
            style={{ borderColor: '#047857', background: '#047857', color: '#fff', borderRadius: 'var(--mm-radius-chip)' }}><Check size={14} aria-hidden /></span>
          <button type="button" disabled={busy} onClick={() => adminCancel(m)} aria-label={`${m.name} 참가 취소`}
            className="mm-press inline-flex items-center justify-center w-7 h-7 border disabled:opacity-50"
            style={{ borderColor: 'color-mix(in srgb, var(--mm-live-bg) 40%, transparent)', background: 'var(--mm-panel)', color: 'var(--mm-live-bg)', borderRadius: 'var(--mm-radius-chip)' }}>
            <X size={14} aria-hidden />
          </button>
        </span>
      )}
      {admin && m.kind !== 'regular' && !m.placed_team_id && (
        <button type="button" disabled={busy} onClick={() => adminCancel(m)} aria-label={`${m.name} 참가 취소`}
          className="mm-press ml-auto inline-flex items-center gap-0.5 min-h-11 px-1.5 text-xs font-bold whitespace-nowrap border disabled:opacity-50 self-center"
          style={{ borderColor: 'color-mix(in srgb, var(--mm-live-bg) 40%, transparent)', color: 'var(--mm-live-bg)', borderRadius: 'var(--mm-radius-chip)' }}>
          <X size={12} strokeWidth={3} aria-hidden />취소
        </button>
      )}
    </li>
  )

  return (
    // 칸 수는 화면 폭이 아니라 이 판이 들어간 칸의 폭으로 정한다(2026-11-11 운영진 — 일정 탭 날짜 카드 안에서 3칸이 겹쳤다)
    <div className="space-y-8px @container">
      {admin && (
        <p className="text-xs hidden lg:block" style={{ color: 'var(--mm-muted)' }}>
          이름을 팀 카드로 끌면 배치. 대기명단으로 끌면 해제.
        </p>
      )}
      {/* 폰: 지금 보는 팀 판 — 누르면 그 팀 카드로 넘어간다(옆으로 밀어도 같이 바뀐다) */}
      {teams.length > 1 && (
        <div className="@[40rem]:hidden">
          <SegBoard ariaLabel="볼 팀" full value={teams[slide]?.id ?? ''} onChange={k => goSlide(teams.findIndex(t => t.id === k))}
            items={teams.map(t => ({ key: t.id, label: `${teamChipName(t.name)} ${yes.filter(e => e.placed_team_id === t.id).length}` }))} />
        </div>
      )}
      <div className={`grid gap-8px ${compact ? '@[40rem]:grid-cols-3' : '@[40rem]:grid-cols-2 @[52rem]:grid-cols-3'}`}>
        <div ref={slider} onScroll={onSlide} aria-label="팀 카드 · 옆으로 넘기기"
          className="min-w-0 flex gap-8px overflow-x-auto snap-x snap-mandatory overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden @[40rem]:contents">
        {teams.map(t => {
          const members = yes.filter(e => e.placed_team_id === t.id)
          return (
            <div key={t.id} className={`${card} @container w-full shrink-0 snap-start [scroll-snap-stop:always] @[40rem]:w-auto`} style={cardStyle(t.id)} {...dropProps(t.id)}>
              <div className="flex items-center justify-between gap-8px">
                <span className="relative inline-flex items-center gap-8px min-w-0">
                  {admin ? (
                    <button type="button" onClick={() => setPicking(p => p === t.id ? null : t.id)} aria-label={`${t.name} 유니폼 색 고르기`}
                      className="mm-press inline-flex items-center justify-center w-11 h-11 -m-2.5">
                      <Dot uniform={t.uniform} />
                    </button>
                  ) : <Dot uniform={t.uniform} />}
                  <b className="font-black text-lg break-keep" style={{ color: 'var(--mm-ink)' }}>
                    <span className="text-xs font-black tracking-widest mr-8px align-middle" style={{ color: 'var(--mm-muted)' }}>TEAM</span>{t.name}
                  </b>
                  {picking === t.id && (
                    <span className="absolute left-0 top-full mt-4px z-20 flex items-center gap-8px p-8px"
                      style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', boxShadow: 'var(--mm-shadow-md)', borderRadius: 'var(--mm-radius-ctl)' }}>
                      {(['yellow', 'white', 'black'] as const).map(u => (
                        <button key={u} type="button" onClick={() => setUniform(t.id, u)} aria-label={`${UNIFORM_NAME[u]} 유니폼`}
                          className="mm-press inline-flex flex-col items-center gap-0.5 min-w-11 min-h-11 px-1 text-xs font-bold" style={{ color: 'var(--mm-ink)' }}>
                          <span className="rounded-full" style={{ width: 22, height: 22, background: UNIFORM_FILL[u], boxShadow: t.uniform === u ? '0 0 0 2px var(--mm-ink)' : 'inset 0 0 0 1.5px var(--mm-rule)' }} />
                          {UNIFORM_NAME[u]}
                        </button>
                      ))}
                      {t.uniform && (
                        <button type="button" onClick={() => setUniform(t.id, null)} className="mm-press min-h-11 px-1 text-xs font-bold underline" style={{ color: 'var(--mm-ink-soft)' }}>지정 풀기</button>
                      )}
                    </span>
                  )}
                </span>
                <span className="text-sm tabular-nums shrink-0" style={{ color: 'var(--mm-muted)' }}>참 {members.length}명</span>
              </div>
              {(() => {
                const inTeam = new Set(members.map(m => m.player_id))
                // 이번 달 이 팀 정규 중 아직 이 팀에 「참」으로 들어오지 않은 사람 — ? 답 안 함 · ✕ 불참
                //   (「참」인데 다른 팀·대기명단에 있으면 거기서 보이므로 여기선 뺀다)
                const rest = closed && !(admin && adminVote) ? [] :   // 마감 뒤에도 운영진에게는 ? · ✕ 정규 줄을 남긴다 — V 로 다시 넣을 수 있게(2026-11-26)
                   (t.regulars ?? []).filter(r => !inTeam.has(r.player_id) && answerOf.get(r.player_id) !== 'yes')
                  .map(r => ({ ...r, mark: answerOf.get(r.player_id) === 'no' ? 'no' as const : 'unknown' as const }))
                  .sort((a, b) => (a.mark === b.mark ? a.name.localeCompare(b.name, 'ko') : a.mark === 'unknown' ? -1 : 1))
                if (members.length === 0 && rest.length === 0) {
                  return <p className="text-sm mt-8px" style={{ color: 'var(--mm-muted)' }}>{admin ? '여기에 끌어다 놓기' : '아직 없어요'}</p>
                }
                // 팀장은 늘 맨 위(답과 상관없이 · 왕관) — 2026-11-09 운영진. 그다음 ✓ 참, 그다음 ? / ✕.
                const leaderId = t.leader_id ?? null
                const restRow = (r: (typeof rest)[number]) => (
                  <li key={r.player_id} className="flex items-baseline gap-8px flex-wrap" style={{ opacity: r.mark === 'no' ? 0.55 : 0.8 }}>
                    {admin && <span className="hidden lg:block w-[14px] shrink-0" aria-hidden />}
                    <Mark kind={r.mark} />
                    <span className="text-base" style={{ color: 'var(--mm-ink)', fontWeight: r.player_id === leaderId ? 800 : undefined, textDecoration: r.mark === 'no' ? 'line-through' : undefined }}>{r.name}</span>
                    {r.player_id === leaderId && <CrownMark />}
                    {positionShortOf(r.position) && <span className="text-sm" style={{ color: 'var(--mm-muted)' }}>{positionShortOf(r.position)}</span>}
                    {!admin && <AttBadge a={attendance?.get(r.player_id)} />}
                    <Vote pid={r.player_id} name={r.name} />
                  </li>
                )
                const leaderMember = members.find(m => m.player_id === leaderId)
                const leaderRest = rest.find(r => r.player_id === leaderId)
                return (
                  <ul className="mt-8px space-y-8px">
                    {leaderMember && <Person key={leaderMember.player_id} m={leaderMember} showKind={false} leader />}
                    {leaderRest && restRow(leaderRest)}
                    {members.filter(m => m.player_id !== leaderId).map(m => <Person key={m.player_id} m={m} showKind={false} />)}
                    {rest.filter(r => r.player_id !== leaderId).map(restRow)}
                  </ul>
                )
              })()}
            </div>
          )
        })}
        </div>
        {(waiting.length > 0 || admin) && (() => {
          // PC·태블릿: 세 팀 아래 한 줄 전체 너비 · 안은 비정규 | 게스트 좌우(2026-11-09 운영진)
          const nonReg = waiting.filter(m => m.kind !== 'guest')
          const guests = waiting.filter(m => m.kind === 'guest')
          const Col = ({ title, rows }: { title: string; rows: RsvpEntryView[] }) => (
            <div className="min-w-0">
              {/* 「0명 · 없어요」 글자가 칸마다 되풀이돼 시끄러웠다(2026-12-01 운영진) — 비면 초록 체크만 */}
              <div className="flex items-center gap-4px text-sm font-black" style={{ color: 'var(--mm-ink-soft)' }}>
                {title}
                {rows.length > 0
                  ? <span className="tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{rows.length}명</span>
                  : <CheckCircle2 size={15} aria-label="대기 없음" style={{ color: '#047857' }} />}
              </div>
              {rows.length === 0 ? null : (
                <ul className="mt-4px divide-y [&>li]:py-1.5" style={{ borderColor: "var(--mm-rule)" }}>{rows.map(m => <Person key={m.player_id} m={m} showKind={false} />)}</ul>
              )}
            </div>
          )
          return (
            <div className={`${card} col-span-full`} style={cardStyle(WAIT, true)} {...dropProps(WAIT)}>
              <div className="flex items-baseline justify-between gap-8px flex-wrap">
                <b className="font-black text-lg" style={{ color: 'var(--mm-ink)' }}>대기명단 <span className="text-sm font-normal" style={{ color: 'var(--mm-muted)' }}>어드민이 팀 수요에 맞춰 배치해요</span></b>
                {waiting.length > 0
                  ? <span className="text-sm tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>{waiting.length}명</span>
                  : <CheckCircle2 size={20} aria-label="대기 없음 · 모두 배치" style={{ color: '#047857' }} />}
              </div>
              {/* 아무도 없으면 비정규·게스트 칸을 통째로 접는다 — 끌어다 놓을 자리(어드민)는 카드 전체가 받는다 */}
              {waiting.length > 0 && (
                <div className="mt-8px grid gap-16px @[40rem]:grid-cols-2">
                  <Col title="비정규" rows={nonReg} />
                  <Col title="게스트" rows={guests} />
                </div>
              )}
            </div>
          )
        })()}
      </div>
      <Sheet open={!!placeFor} onClose={() => setPlaceFor(null)} title={placeFor ? `${placeFor.name} 팀 배치` : '팀 배치'} width="md">
        {placeFor && (
          <SegBoard ariaLabel="배치할 팀" wrap cols="grid-cols-2" disabled={busy}
            value={placeFor.placed_team_id ?? '__wait'}
            items={[...teams.map(t => ({ key: t.id, label: t.name })), { key: '__wait', label: '대기명단' }]}
            onChange={k => { const m = placeFor; setPlaceFor(null); void move(m, k === '__wait' ? null : k) }} />
        )}
      </Sheet>
      <Sheet open={!!ticketAsk} onClose={() => answerTicket(null)} title="쓴 티켓 처리" width="md">
        <p className="text-sm break-keep" style={{ color: 'var(--mm-ink-soft)' }}>
          <b className="whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{ticketAsk?.name}</b> 님 비정규 티켓 1장.
        </p>
        <div className="mm-seg mm-seg-full gap-8px mt-16px">
          <button type="button" onClick={() => answerTicket(true)} className="min-h-11 rounded-[10px] px-3 font-bold text-sm whitespace-nowrap"
            style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>티켓 돌려주기</button>
          <button type="button" onClick={() => answerTicket(false)} className="min-h-11 rounded-[10px] px-3 font-bold text-sm border whitespace-nowrap"
            style={{ borderColor: 'var(--mm-rule)', color: 'var(--mm-ink)', background: 'var(--mm-panel)' }}>사용한 걸로 두기</button>
        </div>
        <p className="text-xs mt-16px break-keep" style={{ color: 'var(--mm-muted)' }}>돌려준 티켓은 회원 월렛에 남아요.</p>
      </Sheet>
    </div>
  )
}

/** 포인트 부족 회원에게 충전 안내 알림(최소 입금액·계좌) — 종 아이콘 하나 */
function SendChargeNotice({ leagueId, playerId, name }: { leagueId: string; playerId: string; name: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  async function send() {
    if (state !== 'idle') return
    if (!confirm(`${name} 님에게 충전 안내를 보낼까요?\n최소 입금액·계좌가 알림함과 폰으로 가요.`)) return
    setState('busy')
    track('rsvp_click', { what: 'charge_notice' })
    const res = await fetch(`/api/leagues/${leagueId}/notices/admin`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ template: 'charge', playerId }),
    }).catch(() => null)
    const j = await res?.json().catch(() => ({})) ?? {}
    if (!res?.ok) { toast.error(j.error ?? '보내지 못했어요'); setState('idle'); return }
    toast.success(j.pushed > 0 ? `${name} 님에게 보냄 · 폰 알림 ${j.pushed}대` : `${name} 님 알림함에 보냄(폰 알림 미설정)`)
    setState('done')
  }
  return (
    <button type="button" onClick={send} disabled={state !== 'idle'} aria-label={`${name} 님에게 충전 안내 보내기`}
      title={state === 'done' ? '충전 안내 보냄' : '충전 안내 보내기'}
      className="mm-press inline-flex items-center justify-center w-11 h-11 -my-2 shrink-0 disabled:opacity-60" style={{ color: state === 'done' ? '#047857' : 'var(--mm-live-bg)' }}>
      {state === 'done' ? <Check size={16} aria-hidden /> : <BellRing size={16} aria-hidden />}
    </button>
  )
}
