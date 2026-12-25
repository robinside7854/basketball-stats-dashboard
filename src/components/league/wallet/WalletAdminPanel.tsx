'use client'
// 미라클 월렛 — 어드민 칸 (팀 어드민 누구나 · CEO, 2026-11-09 운영진)
//   ① 확인 기다리는 요청 — 충전(통장 입금 확인 → 승인, 5만원↑ 보너스는 자동) · 환불(회원 계좌로 송금 → 「송금했어요」)
//   ② 회원별 잔액(합계) — 누르면 그 회원의 내역 · 티켓(사용 처리 · 돌려주기) + 보정(이유 필수, 회원도 내역에서 본다)
//   ③ 처리 내역 — 달별 · 충전/환불 · 그 달 합계(2026-11-10 운영진)
//   서버가 매 요청 canEditLeague 로 다시 확인한다 — 이 칸이 보이는 것은 화면 표시일 뿐.
import { useClub } from '@/contexts/ClubContext'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import { Check, X, Search, Copy, Ticket, ChevronDown } from 'lucide-react'
import { refreshPendingCharges } from '@/lib/hooks/usePendingCharges'
import SectionCard from '@/components/league/ui/SectionCard'
import Sheet from '@/components/league/ui/Sheet'
import BankAutoBox from './BankAutoBox'
import PassSaleBox from './PassSaleBox'
import { LedgerList, RequestList, TicketList, MonthSelect, monthKey, fmtP, fmtWhen, ticketTitle, type LedgerItem, type RequestItem, type TicketItem } from './walletParts'

/** 월렛이 생긴 달(2026-11)부터 이번 달까지, 최근이 앞 */
function walletMonths(): string[] {
  const now = monthKey(new Date().toISOString())
  const out: string[] = []
  let [y, m] = now.split('-').map(Number)
  while (out.length < 36 && (y > 2026 || (y === 2026 && m >= 11))) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    m -= 1; if (m === 0) { m = 12; y -= 1 }
  }
  return out
}

/** 환불 계좌에서 계좌번호(숫자·하이픈)만 — 「카카오뱅크 3333000000000」 → 「3333000000000」 */
function accountDigits(a: string | null): string | null {
  const m = (a ?? '').match(/\d[\d-]{6,}\d/)
  return m ? m[0] : null
}

function copyAccount(a: string | null) {
  const d = accountDigits(a)
  if (!d) return
  navigator.clipboard?.writeText(d).then(() => toast.success(`계좌번호를 복사했어요 · ${d}`), () => toast.error('복사하지 못했어요'))
}

interface AdminRes {
  pending: RequestItem[]
  recent: RequestItem[]
  members: Member[]
  total: number
  /** 비정규 한 번 값 — 「부족」 기준 */
  ticket_price?: number | null
}
type Member = { player_id: string; name: string; balance: number; tickets?: number; pass?: boolean }

export default function WalletAdminPanel({ leagueId, onChanged }: { leagueId: string; onChanged: () => void }) {
  const [data, setData] = useState<AdminRes | null>(null)
  const clubFeatures = useClub().features
  const [busyId, setBusyId] = useState<string | null>(null)
  const [openPlayer, setOpenPlayer] = useState<{ player_id: string; name: string; balance: number } | null>(null)
  const [ledger, setLedger] = useState<LedgerItem[] | null>(null)
  const [tickets, setTickets] = useState<TicketItem[]>([])
  const [refundable, setRefundable] = useState(0)
  const [sheetTab, setSheetTab] = useState<'ledger' | 'tickets'>('tickets')
  const [adjAmount, setAdjAmount] = useState('')
  const [adjSign, setAdjSign] = useState<1 | -1>(1)
  const [adjMemo, setAdjMemo] = useState('')
  // 지금 판매 중인 정규권 — 회원 창의 「대신 사기」(2026-12-01 운영진)
  const [openSale, setOpenSale] = useState<{ month: string; sold: number; capacity: number } | null>(null)
  // 처리 내역 — 달별로 보기(2026-11-10 운영진) · 종류(전체·충전·환불)
  const [histMonth, setHistMonth] = useState(() => monthKey(new Date().toISOString()))
  const [histKind, setHistKind] = useState<'all' | 'charge' | 'refund'>('all')
  const [history, setHistory] = useState<RequestItem[] | null>(null)
  // 회원별 잔액(2026-11-11 운영진 「한눈에 안 보인다」) — 요약 세 칸 · 한 줄 목록 · 잔액 없음은 접기 → MemberBalances
  const [query, setQuery] = useState('')
  const [onlyShort, setOnlyShort] = useState(false)
  const [showEmpty, setShowEmpty] = useState(false)

  const api = `/api/leagues/${leagueId}/wallet/admin`
  const load = useCallback(async (): Promise<AdminRes | null> => {
    const res = await fetch(api, { cache: 'no-store' })
    if (!res.ok) return null
    const j = await res.json() as AdminRes
    setData(j)
    return j
  }, [api])
  useEffect(() => { void load() }, [load])
  const loadHistory = useCallback(async () => {
    setHistory(null)
    const res = await fetch(`${api}?history=${histMonth}`, { cache: 'no-store' })
    const j = res.ok ? await res.json() : { rows: [] }
    setHistory(j.rows ?? [])
  }, [api, histMonth])
  useEffect(() => { void loadHistory() }, [loadHistory])

  async function post(body: Record<string, unknown>): Promise<boolean> {
    const res = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) { toast.error(j.error ?? '처리하지 못했어요'); return false }
    return true
  }

  async function review(r: RequestItem, decision: 'approve' | 'reject') {
    track('wallet_click', { what: `admin_${decision}` })
    const refund = r.kind === 'refund'
    let note: string | null = null
    if (decision === 'approve') {
      const msg = refund
        ? `${r.name} 님 환불 ${r.amount.toLocaleString()}원\n받을 계좌: ${r.refund_account ?? ''} (${r.depositor_name})\n\n이 계좌로 송금했나요? 「확인」을 누르면 장부에 환불이 기록되고 회원 잔액이 0P 가 돼요.\n(금액은 지금 시점으로 다시 계산돼요)`
        : `${r.name} · 입금자 「${r.depositor_name}」 ${r.amount.toLocaleString()}원\n통장에서 입금을 확인했나요? 승인하면 바로 포인트가 들어갑니다(5만원 이상이면 보너스도).`
      if (!confirm(msg)) return
    } else {
      note = prompt('반려 이유 (회원에게 보여요 · 비워도 됨)', refund ? '' : '입금 확인이 안 돼요')
      if (note === null) return
    }
    setBusyId(r.id)
    try {
      if (await post({ action: 'review', requestId: r.id, decision, note })) {
        toast.success(decision === 'reject' ? '반려했어요' : refund ? `${r.name} 님 환불을 기록했어요` : `${r.name} 님 충전을 승인했어요`)
        await load(); void loadHistory(); onChanged(); void refreshPendingCharges(leagueId)
      }
    } finally { setBusyId(null) }
  }

  async function openMember(m: AdminRes['members'][number]) {
    track('wallet_click', { what: 'admin_member' })
    setOpenPlayer(m); setLedger(null); setTickets([]); setRefundable(0); setAdjAmount(''); setAdjMemo(''); setAdjSign(1)
    const [res, saleRes] = await Promise.all([
      fetch(`${api}?playerId=${m.player_id}`, { cache: 'no-store' }),
      fetch(`${api}?sales=1`, { cache: 'no-store' }).catch(() => null),
    ])
    const sales = saleRes?.ok ? ((await saleRes.json()).sales ?? []) as Array<{ month: string; sold: number; capacity: number; state: string }> : []
    const live = sales.find(x => x.state === 'open') ?? null
    setOpenSale(live ? { month: live.month, sold: live.sold, capacity: live.capacity } : null)
    if (res.ok) {
      const j = await res.json() as { ledger: LedgerItem[]; tickets: TicketItem[]; refundable: number }
      setLedger(j.ledger); setTickets(j.tickets ?? []); setRefundable(j.refundable ?? 0)
    }
  }

  // 회원 대신 정규권 사기 — 그 회원의 남은 포인트로(남은 비정규 티켓 할인 자동 · 판매 기간·정원 그대로)
  async function buyPassFor() {
    track('wallet_click', { what: 'admin_buy_for' })
    if (!openPlayer || !openSale) return
    const mon = `${Number(openSale.month.slice(5, 7))}월`
    if (!confirm(`${openPlayer.name} 님 ${mon} 정규권을 대신 살까요?\n${openPlayer.name} 님 포인트에서 빠져요.\n남은 비정규 티켓이 있으면 할인에 써요.`)) return
    setBusyId('buy_pass')
    try {
      const send = (credit: boolean) => fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'buy_pass_for', playerId: openPlayer.player_id, month: openSale.month, credit }) })
      let res = await send(false)
      let j = await res.json().catch(() => ({}))
      // 포인트가 모자라면 외상으로 살지 묻는다 — 잔액이 마이너스(미납)가 되고, 입금하면 자동 충전으로 채워진다.
      if (!res.ok && j.short) {
        if (!confirm(`${openPlayer.name} 님 포인트가 모자라요.\n외상으로 살까요?\n잔액이 마이너스(미납)가 돼요.\n입금하면 자동 충전으로 채워져요.`)) return
        res = await send(true)
        j = await res.json().catch(() => ({}))
      }
      if (!res.ok) { toast.error(j.error ?? '사지 못했어요'); return }
      toast.success(`${mon} 정규권 구매 완료${j.credit ? ' · 외상(미납)' : ''}${j.free ? ' · 운영진 무료' : j.discount_tickets ? ` · 티켓 ${j.discount_tickets}장 할인` : ''}${j.team_name ? ` · ${j.team_name}` : j.assigned === 'none' ? ' · 팀 지정 필요' : ''}`)
      await reopen()
    } finally { setBusyId(null) }
  }

  async function reopen(delta = 0) {
    if (!openPlayer) return
    await load(); onChanged()
    await openMember({ ...openPlayer, balance: openPlayer.balance + delta })
  }

  // 비정규 티켓 사용 처리 — 참가신청(다음 단계)이 붙기 전까지 어드민이 손으로 한다.
  async function useTicket() {
    track('wallet_click', { what: 'admin_use_ticket' })
    if (!openPlayer) return
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' })
    const date = prompt(`${openPlayer.name} 님 비정규 티켓 한 장을 사용 처리해요.\n경기 날짜 (YYYY-MM-DD)`, today)
    if (date === null) return
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) { toast.error('날짜를 2026-11-14 처럼 적어 주세요'); return }
    setBusyId('use')
    try {
      if (await post({ action: 'use_ticket', playerId: openPlayer.player_id, date: date.trim(), note: '어드민 사용 처리' })) {
        toast.success('비정규 티켓 한 장을 사용 처리했어요')
        await reopen()
      }
    } finally { setBusyId(null) }
  }

  async function returnTicket(t: TicketItem) {
    track('wallet_click', { what: 'admin_return_ticket' })
    const note = prompt(`${ticketTitle(t)} — ${fmtP(t.price)}를 돌려줘요(포인트 환불).\n이유 (필수 · 회원도 내역에서 봐요)`, '')
    if (note === null) return
    if (!note.trim()) { toast.error('이유를 적어 주세요'); return }
    setBusyId(t.id)
    try {
      if (await post({ action: 'return_ticket', ticketId: t.id, note: note.trim() })) {
        toast.success('티켓을 돌려줬어요')
        await reopen(t.price)
      }
    } finally { setBusyId(null) }
  }

  async function adjust() {
    track('wallet_click', { what: 'admin_adjust' })
    if (!openPlayer) return
    const n = Number(adjAmount)
    if (!Number.isInteger(n) || n <= 0) { toast.error('금액을 숫자로 적어 주세요'); return }
    if (!adjMemo.trim()) { toast.error('이유를 적어 주세요'); return }
    const signed = n * adjSign
    if (!confirm(`${openPlayer.name} 님 ${signed > 0 ? '+' : '−'}${n.toLocaleString()}P\n이유: ${adjMemo.trim()}\n장부에 남고 되돌리려면 반대 보정을 해야 해요.`)) return
    setBusyId('adjust')
    try {
      if (await post({ action: 'adjust', playerId: openPlayer.player_id, amount: signed, memo: adjMemo.trim() })) {
        toast.success('보정했어요')
        const fresh = await load(); onChanged()
        // 다시 받은 잔액으로 연다(2026-11-10 리뷰 — 「열 때 본 잔액 + 보정액」으로 계산하면 그사이 다른 처리가 빠졌다)
        const m = fresh?.members.find(x => x.player_id === openPlayer.player_id)
        await openMember(m ?? { ...openPlayer, balance: openPlayer.balance + signed })
      }
    } finally { setBusyId(null) }
  }

  if (!data) return null

  return (
    <>
      {/* 월렛 「핵심만」 1단계(2026-12-05 운영진): 자동 충전이 자리 잡아 대기 요청이 거의 늘 0 — 0건이면 한 줄로 접는다 */}
      {data.pending.length === 0 ? (
        <div className="flex items-center gap-2 px-4 min-h-11 text-sm font-bold break-keep" style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)', color: 'var(--mm-ink-soft)' }}>
          <Check size={16} aria-hidden style={{ color: 'var(--mm-ink)' }} />기다리는 충전·환불 요청 없음
        </div>
      ) : (
      <SectionCard variant="standalone" emphasized>
        <h3 className="font-black text-lg break-keep" style={{ color: 'var(--mm-ink)' }}>충전·환불 확인 · {data.pending.length}건</h3>
        <p className="text-xs mb-16px break-keep" style={{ color: 'var(--mm-muted)' }}>충전은 입금 확인 · 환불은 송금 뒤 「송금했어요」</p>
        {(
          <ul>
            {data.pending.map(r => (
              <li key={r.id} className="py-16px flex flex-wrap items-center justify-between gap-x-16px gap-y-8px" style={{ borderBottom: '1px solid var(--mm-rule)' }}>
                <div className="min-w-0 flex-1 basis-56">
                  <div className="font-black" style={{ color: 'var(--mm-ink)' }}>
                    <span className="inline-flex items-center px-8px mr-8px text-xs" style={{ background: r.kind === 'refund' ? 'var(--mm-live-bg)' : 'var(--mm-yellow)', color: r.kind === 'refund' ? '#fff' : 'var(--mm-black)', borderRadius: 'var(--mm-radius-chip)' }}>{r.kind === 'refund' ? '환불' : '충전'}</span>
                    {r.name} <span className="tabular-nums whitespace-nowrap">{r.amount.toLocaleString()}원</span>
                  </div>
                  <div className="text-xs" style={{ color: 'var(--mm-muted)' }}>
                    {r.kind === 'refund' ? <>보낼 계좌 <span className="whitespace-nowrap">{r.refund_account ?? ''}</span> ({r.depositor_name})</> : `입금자 ${r.depositor_name}`} · <span className="whitespace-nowrap">{fmtWhen(r.created_at)}</span>
                  </div>
                  {r.kind === 'refund' && accountDigits(r.refund_account) && (
                    // 계좌번호만 복사(은행 이름·예금주 빼고) — 송금 앱에 바로 붙여 넣게(2026-11-09 운영진)
                    <button type="button" onClick={() => copyAccount(r.refund_account)}
                      className="mm-press mt-4px inline-flex items-center gap-1 min-h-11 px-2 text-xs font-bold border border-[color:var(--mm-rule)]"
                      style={{ color: 'var(--mm-ink)', borderRadius: 'var(--mm-radius-chip)' }}>
                      <Copy size={13} aria-hidden />계좌번호 복사 <span className="tabular-nums" style={{ color: 'var(--mm-muted)' }}>{accountDigits(r.refund_account)}</span>
                    </button>
                  )}
                </div>
                <div className="flex gap-8px shrink-0 ml-auto">
                  <button
                    type="button" disabled={busyId === r.id} onClick={() => review(r, 'approve')}
                    className="mm-press inline-flex items-center gap-1 min-h-11 px-2.5 text-sm font-black whitespace-nowrap disabled:opacity-50"
                    style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)' }}
                  ><Check size={16} aria-hidden />{r.kind === 'refund' ? '송금했어요' : '승인'}</button>
                  <button
                    type="button" disabled={busyId === r.id} onClick={() => review(r, 'reject')}
                    className="mm-press inline-flex items-center gap-1 min-h-11 px-2.5 text-sm font-bold whitespace-nowrap border border-[color:var(--mm-rule)] disabled:opacity-50"
                    style={{ color: 'var(--mm-ink)' }}
                  ><X size={16} aria-hidden />반려</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      )}

      {/* 정규권 판매(2026-11-10 운영진 — 운영진이 기간·정원을 열고 선착순) */}
      <SectionCard variant="standalone">
        <PassSaleBox leagueId={leagueId} />
      </SectionCard>

      {/* 처리 내역 — 달별(2026-11-10 운영진). 처리한 날(KST) 기준 · 그 달 합계를 위에 */}
      <SectionCard variant="standalone">
        <h3 className="font-black text-lg" style={{ color: 'var(--mm-ink)' }}>처리 내역</h3>
        <div className="mt-8px mb-8px flex flex-wrap items-center gap-8px">
          <MonthSelect value={histMonth} months={walletMonths()} onChange={setHistMonth} />
          <div className="mm-seg gap-8px">
          {(['all', 'charge', 'refund'] as const).map(k => (
            <button key={k} type="button" onClick={() => setHistKind(k)}
              className="mm-press min-h-11 px-3 text-sm font-bold border whitespace-nowrap"
              style={{
                borderColor: histKind === k ? 'var(--mm-ink)' : 'var(--mm-rule)',
                background: histKind === k ? 'var(--mm-yellow)' : 'var(--mm-panel)',
                color: histKind === k ? 'var(--mm-black)' : 'var(--mm-ink)',
              }}>{k === 'all' ? '전체' : k === 'charge' ? '충전' : '환불'}</button>
          ))}
          </div>
        </div>
        {history === null ? <p className="text-sm py-8px" style={{ color: 'var(--mm-muted)' }}>불러오는 중</p> : (() => {
          const ok = (r: RequestItem) => r.status === 'approved'
          const charges = history.filter(r => r.kind === 'charge' && ok(r))
          const refunds = history.filter(r => r.kind === 'refund' && ok(r))
          const sum = (rs: RequestItem[]) => rs.reduce((a, r) => a + r.amount, 0)
          const shown = history.filter(r => histKind === 'all' || r.kind === histKind)
          return (
            <>
              <div className="grid grid-cols-2 gap-8px mb-8px">
                <div className="px-16px py-8px" style={{ background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-ctl)' }}>
                  <div className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>충전 완료 {charges.length}건</div>
                  <div className="font-black tabular-nums" style={{ color: 'var(--mm-ink)' }}>{sum(charges).toLocaleString()}원</div>
                </div>
                <div className="px-16px py-8px" style={{ background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-ctl)' }}>
                  <div className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>환불 송금 {refunds.length}건</div>
                  <div className="font-black tabular-nums" style={{ color: 'var(--mm-ink)' }}>{sum(refunds).toLocaleString()}원</div>
                </div>
              </div>
              <RequestList key={`${histMonth}-${histKind}`} rows={shown} emptyTitle="이 달에 처리한 요청이 없어요" />
            </>
          )
        })()}
      </SectionCard>

      <SectionCard variant="standalone">
        <MemberBalances data={data} query={query} setQuery={setQuery} onlyShort={onlyShort} setOnlyShort={setOnlyShort}
          showEmpty={showEmpty} setShowEmpty={setShowEmpty} onOpen={openMember} />
      </SectionCard>

      {/* 미모바스켓 잔액 옮기기는 2026-11-10 이관을 마쳐 화면에서 뺐다(운영진) — MimoImportBox·API 파일은 남김 */}
      {clubFeatures.bank_auto && <SectionCard variant="standalone">
        <BankAutoBox leagueId={leagueId} members={data.members} onCharged={() => { void load(); onChanged() }} />
      </SectionCard>}

      <Sheet open={!!openPlayer} onClose={() => setOpenPlayer(null)} title={openPlayer ? `${openPlayer.name} · ${fmtP(openPlayer.balance)}` : ''}>
        <div className="space-y-16px">
          {openSale && openPlayer && (() => {
            const mon = `${Number(openSale.month.slice(5, 7))}월`
            const has = tickets.some(t => t.kind === 'regular_pass' && t.month === openSale.month && t.status !== 'returned')
            const full = openSale.sold >= openSale.capacity
            const owing = openPlayer.balance < 0
            return (
              <div className="space-y-8px p-16px break-keep" style={{ background: 'var(--mm-panel-alt)' }}>
                <div className="font-bold text-sm" style={{ color: 'var(--mm-ink)' }}>{mon} 정규권 대신 사기</div>
                <p className="text-xs" style={{ color: 'var(--mm-muted)' }}>회원 포인트로 구매 · 남은 티켓 자동 할인.</p>
                <p className="text-xs" style={{ color: 'var(--mm-muted)' }}>모자라면 외상 · 입금 때 자동 상환.</p>
                {owing && <p className="text-xs font-bold" style={{ color: 'var(--mm-live-bg)' }}>미납 {fmtP(-openPlayer.balance)}. 충전 후 구매 가능.</p>}
                <button
                  type="button" disabled={busyId === 'buy_pass' || has || full || owing} onClick={buyPassFor}
                  className="mm-press w-full min-h-11 font-black disabled:opacity-50"
                  style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)' }}
                >{has ? `${mon} 정규권 이미 있음` : full ? `정원 마감 ${openSale.sold}/${openSale.capacity}` : `${mon} 정규권 사기 · 판매 ${openSale.sold}/${openSale.capacity}`}</button>
              </div>
            )
          })()}
          <div className="space-y-8px p-16px" style={{ background: 'var(--mm-panel-alt)' }}>
            <div className="font-bold text-sm" style={{ color: 'var(--mm-ink)' }}>보정 (잘못 들어간 것 바로잡기)</div>
            <div className="flex gap-8px">
              {([1, -1] as const).map(s => (
                <button
                  key={s} type="button" onClick={() => setAdjSign(s)}
                  className="mm-press min-h-11 px-3 text-sm font-bold border"
                  style={{
                    borderColor: adjSign === s ? 'var(--mm-ink)' : 'var(--mm-rule)',
                    background: adjSign === s ? 'var(--mm-yellow)' : 'var(--mm-panel)',
                    color: adjSign === s ? 'var(--mm-black)' : 'var(--mm-ink)',
                  }}
                >{s > 0 ? '더하기' : '빼기'}</button>
              ))}
              <input
                inputMode="numeric" value={adjAmount} onChange={e => setAdjAmount(e.target.value.replace(/[^\d]/g, ''))}
                placeholder="금액" aria-label="보정 금액"
                className="flex-1 min-w-0 min-h-11 px-3 border border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)] text-base tabular-nums"
              />
            </div>
            <input
              value={adjMemo} onChange={e => setAdjMemo(e.target.value)} maxLength={200}
              placeholder="이유 (필수 · 회원도 내역에서 봐요)" aria-label="보정 이유"
              className="w-full min-h-11 px-3 border border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)] text-base"
            />
            <button
              type="button" disabled={busyId === 'adjust'} onClick={adjust}
              className="mm-press w-full min-h-11 font-black disabled:opacity-50"
              style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)' }}
            >보정하기</button>
          </div>
          <p className="text-sm" style={{ color: 'var(--mm-ink-soft)' }}>
            비정규 티켓 남은 {tickets.filter(t => t.kind === 'non_regular' && t.status === 'active').length}장 · 환불 가능 {refundable.toLocaleString()}원
          </p>
          <div className="flex gap-8px">
            {(['tickets', 'ledger'] as const).map(k => (
              <button
                key={k} type="button" onClick={() => setSheetTab(k)}
                className="mm-press flex-1 min-h-11 text-sm font-bold border"
                style={{
                  borderColor: sheetTab === k ? 'var(--mm-ink)' : 'var(--mm-rule)',
                  background: sheetTab === k ? 'var(--mm-yellow)' : 'var(--mm-panel)',
                  color: sheetTab === k ? 'var(--mm-black)' : 'var(--mm-ink)',
                }}
              >{k === 'tickets' ? '티켓' : '포인트 내역'}</button>
            ))}
          </div>
          {!ledger ? <p className="text-sm" style={{ color: 'var(--mm-muted)' }}>불러오는 중</p> : sheetTab === 'ledger' ? <LedgerList rows={ledger} monthFilter /> : (
            <div className="space-y-8px">
              {tickets.some(t => t.kind === 'non_regular' && t.status === 'active') && (
                <button
                  type="button" disabled={busyId === 'use'} onClick={useTicket}
                  className="mm-press w-full min-h-11 text-sm font-black border border-[color:var(--mm-ink)] disabled:opacity-50"
                  style={{ color: 'var(--mm-ink)' }}
                >비정규 티켓 한 장 사용 처리</button>
              )}
              <TicketList
                rows={tickets}
                actions={t => t.status === 'returned' ? null : (
                  <button
                    type="button" disabled={busyId === t.id} onClick={() => returnTicket(t)}
                    className="mm-press min-h-11 px-3 text-sm font-bold border border-[color:var(--mm-rule)] disabled:opacity-50"
                    style={{ color: 'var(--mm-ink)' }}
                  >{t.kind === 'regular_pass' ? '돌려주기 (포인트 · 할인 티켓)' : '돌려주기 (포인트 환불)'}</button>
                )}
              />
            </div>
          )}
        </div>
      </Sheet>
    </>
  )
}

/** 회원별 잔액(2026-11-11 운영진 「한눈에 안 보인다」)
 *  · 요약 세 칸: 총 잔액 · 잔액 있는 회원 · 부족(잔액이 비정규 한 번 값보다 적고 남은 티켓 0 — 누르면 그 사람만)
 *  · 한 줄 목록(잔액 많은 순 · PC 두 줄 나란히): 이름 · 이번 달 정규권(검정 표) · 남은 비정규 티켓(노란 표) · 잔액
 *  · 잔액 0P · 티켓 0 · 정규권 없음 = 맨 아래 「잔액 없음 N명」으로 접기(이름 칩, 누르면 내역)
 *  그림은 숫자를 대신할 때만 — 잔액 옆에 막대를 붙이지 않는다. */
function MemberBalances({ data, query, setQuery, onlyShort, setOnlyShort, showEmpty, setShowEmpty, onOpen }: {
  data: AdminRes; query: string; setQuery: (v: string) => void
  onlyShort: boolean; setOnlyShort: (v: boolean) => void
  showEmpty: boolean; setShowEmpty: (v: boolean) => void
  onOpen: (m: Member) => void
}) {
  const price = data.ticket_price ?? null
  const isEmpty = (m: Member) => m.balance === 0 && !(m.tickets ?? 0) && !m.pass
  const isShort = (m: Member) => price != null && m.balance > 0 && m.balance < price && !(m.tickets ?? 0)
  const active = data.members.filter(m => !isEmpty(m))
  const empty = data.members.filter(isEmpty)
  const short = active.filter(isShort)
  const q = query.trim().normalize('NFC').replace(/\s/g, '')
  const match = (m: Member) => m.name.normalize('NFC').replace(/\s/g, '').includes(q)
  const shown = q ? data.members.filter(match) : onlyShort ? short : active

  const tile = 'flex flex-col gap-4px p-8px sm:p-16px text-left border'
  return (
    <div className="break-keep">
      <h3 className="font-black text-lg" style={{ color: 'var(--mm-ink)' }}>회원별 잔액</h3>
      <div className="grid grid-cols-[1.5fr_1fr_1fr] gap-8px mt-8px">
        <div className={tile} style={{ borderColor: 'var(--mm-rule)', background: 'var(--mm-panel-alt)' }}>
          <span className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>총 잔액</span>
          <span className="font-black text-[15px] sm:text-xl tabular-nums whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{fmtP(data.total)}</span>
        </div>
        <div className={tile} style={{ borderColor: 'var(--mm-rule)', background: 'var(--mm-panel-alt)' }}>
          <span className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>잔액 있음</span>
          <span className="font-black text-base sm:text-xl tabular-nums" style={{ color: 'var(--mm-ink)' }}>{data.members.filter(m => m.balance > 0).length}명</span>
        </div>
        <button type="button" onClick={() => { setOnlyShort(!onlyShort); setQuery('') }} aria-pressed={onlyShort}
          disabled={price == null}
          className={`mm-press ${tile} disabled:opacity-50`}
          style={{
            borderColor: onlyShort ? 'var(--mm-live-bg)' : short.length > 0 ? 'color-mix(in srgb, var(--mm-live-bg) 45%, transparent)' : 'var(--mm-rule)',
            background: onlyShort ? 'color-mix(in srgb, var(--mm-live-bg) 12%, transparent)' : 'var(--mm-panel-alt)',
          }}>
          <span className="text-xs font-bold" style={{ color: short.length > 0 ? 'var(--mm-live-bg)' : 'var(--mm-muted)' }}>
            부족{price != null ? <span className="font-normal hidden sm:inline"> · {fmtP(price)} 미만</span> : null}
          </span>
          <span className="font-black text-base sm:text-xl tabular-nums" style={{ color: short.length > 0 ? 'var(--mm-live-bg)' : 'var(--mm-ink)' }}>{short.length}명</span>
        </button>
      </div>

      <label className="relative block mt-8px">
        <Search size={16} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--mm-muted)' }} />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="이름 찾기" aria-label="회원 이름 찾기"
          className="w-full min-h-11 pl-9 pr-3 border border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)] text-base" />
      </label>
      {onlyShort && !q && (
        <p className="text-xs mt-8px" style={{ color: 'var(--mm-ink-soft)' }}>
          남은 티켓이 없고 잔액이 {price != null ? fmtP(price) : '비정규 한 번 값'}보다 적은 회원이에요. 「부족」 칸을 다시 누르면 전체로 돌아가요.
        </p>
      )}

      {shown.length === 0 ? (
        <p className="text-sm py-16px" style={{ color: 'var(--mm-ink-soft)' }}>{q ? '찾는 이름이 없어요' : onlyShort ? '부족한 회원이 없어요' : '잔액이 있는 회원이 없어요'}</p>
      ) : (
        // 세로 길이 줄이기(2026-11-11 운영진 「여전히 길다」) — 폰 2칸 · 태블릿 3칸 · PC 4칸, 줄 높이 낮게
        <ul className="mt-8px grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-16px sm:gap-x-24px">
          {shown.map(m => {
            const sh = isShort(m)
            return (
              <li key={m.player_id} style={{ borderBottom: '1px solid var(--mm-rule)' }}>
                <button type="button" onClick={() => onOpen(m)} title={sh ? '부족 — 남은 티켓 없고 비정규 한 번 값보다 적어요' : undefined}
                  className="mm-press w-full flex flex-wrap items-center gap-x-1 min-h-11 px-1 py-1 text-left hover:bg-[color:var(--mm-panel-alt)]">
                  <span className="font-bold text-sm whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{m.name}</span>
                  {/* 정규권 = 검정 표 + 금색 테(왕관은 팀장 표시라 쓰지 않는다 — 2026-11-12 운영진) · 비정규 = 노란 표 */}
                  {m.pass && <span title="이번 달 정규권" aria-label="이번 달 정규권" className="inline-flex items-center justify-center px-4px h-4 shrink-0" style={{ background: '#111', color: '#D4AF37', boxShadow: 'inset 0 0 0 1px #D4AF37', borderRadius: 'var(--mm-radius-chip)' }}><Ticket size={11} strokeWidth={2.5} aria-hidden /></span>}
                  {(m.tickets ?? 0) > 0 && (
                    <span title={`남은 비정규 티켓 ${m.tickets}장`} className="inline-flex items-center gap-4px px-4px text-[12px] font-black whitespace-nowrap shrink-0"
                      style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-chip)' }}>
                      <Ticket size={10} aria-hidden />{m.tickets}
                    </span>
                  )}
                  <span className="ml-auto font-black text-sm tabular-nums whitespace-nowrap shrink-0"
                    style={{ color: m.balance < 0 ? 'var(--mm-live-bg)' : m.balance > 0 ? (sh ? 'var(--mm-live-bg)' : 'var(--mm-ink)') : 'var(--mm-muted)' }}>
                    {m.balance < 0 && <span className="text-[12px] font-bold mr-4px">미납</span>}{m.balance.toLocaleString()}<span className="text-[12px] font-bold">P</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {!q && !onlyShort && empty.length > 0 && (
        <div className="mt-16px">
          <button type="button" onClick={() => setShowEmpty(!showEmpty)} aria-expanded={showEmpty}
            className="mm-press inline-flex items-center gap-1 min-h-11 text-sm font-bold" style={{ color: 'var(--mm-ink-soft)' }}>
            잔액 없음 {empty.length}명
            <ChevronDown size={16} aria-hidden style={{ transform: showEmpty ? 'rotate(180deg)' : undefined, transition: 'transform .15s' }} />
          </button>
          {showEmpty && (
            <div className="flex flex-wrap gap-8px mt-4px">
              {empty.map(m => (
                <button key={m.player_id} type="button" onClick={() => onOpen(m)}
                  className="mm-press min-h-11 px-2.5 text-sm border whitespace-nowrap"
                  style={{ borderColor: 'var(--mm-rule)', color: 'var(--mm-ink-soft)', borderRadius: 'var(--mm-radius-chip)' }}>{m.name}</button>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="text-xs mt-8px" style={{ color: 'var(--mm-muted)' }}>이름을 누르면 그 회원의 내역과 보정 칸이 열려요.</p>
    </div>
  )
}
