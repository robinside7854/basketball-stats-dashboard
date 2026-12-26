'use client'
// 홈 맨 위 「이번 주 참가신청」 카드 (2026-11-09 운영진 — 월요일 00시가 되면 홈 상단에 뜨고, 거기서 바로 참/불)
//   월~금: 참/불 버튼 + 지금 몇 명(정원 대비) · 신청 기간이 끝나면 UPCOMING(다음 주는 월요일에 열린다). 참가신청 마감은 2026-11-30 폐지.
//   열고 닫는 것은 서버 시각 계산(lib/rsvp/weekly.ts) — 이 카드는 받은 window 를 그대로 그린다.
//   비회원·참가신청을 안 쓰는 리그면 아무것도 그리지 않는다.
//   홈은 내 참/불·게스트 신청만. 팀별 현황은 /rsvp(회원 보기 전용 · 어드민만 배치·수정).
import { useCallback, useEffect, useState, useRef } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { Check, X, ChevronRight, UserPlus } from 'lucide-react'
import DrawCheck from '@/components/ui/DrawCheck'
import SectionCard from '@/components/league/ui/SectionCard'
import type { RsvpRes } from './rsvpTypes'
import { dateLabel, countByKind } from './rsvpTypes'
import GuestRequestSheet from './GuestRequestSheet'
import ChargeGuideSheet, { type ChargeGuide } from '@/components/league/wallet/ChargeGuideSheet'

export default function RsvpHomeCard({ leagueId, base }: { leagueId: string; base: string }) {
  const { memberPreview, isEditMode } = useLeagueEditMode()
  const [data, setData] = useState<RsvpRes | null>(null)
  const [failed, setFailed] = useState(false)
  const [showVote, setShowVote] = useState(false)   // UPCOMING 카드에서 「참·불 바꾸기」를 눌렀을 때만 참/불 화면
  const [busy, setBusy] = useState(false)
  // 화면이 다시 그려지기 전의 빠른 두 번 누르기도 막는다(버튼 disabled 는 다음 그리기부터 먹는다)
  const inFlight = useRef(false)
  const [guestOpen, setGuestOpen] = useState(false)
  // 포인트 부족 충전 안내 창(2026-12-08 운영진 — 비정규 「참」을 서버가 402 로 막으면 띄운다)
  const [chargeGuide, setChargeGuide] = useState<ChargeGuide | null>(null)
  // 「참」 공 날리기(2026-11-29 운영진) — 참 버튼에서 주황 공이 튀어 내 자리(첫 검정 공)로 들어간다
  const yesBtnRef = useRef<HTMLButtonElement>(null)
  // 「참」 성공 때마다 단추 안 체크를 다시 그린다(2026-12-18 운영진 · 0 = 그냥 아이콘)
  const [yesDraw, setYesDraw] = useState(0)
  const ballGridRef = useRef<HTMLDivElement>(null)
  const api = `/api/leagues/${leagueId}/rsvp`

  const load = useCallback(async () => {
    const res = await fetch(api, { cache: 'no-store' }).catch(() => null)
    // 실패를 말없이 삼키지 않는다(2026-12-02 운영진) — 연결 끊김·서버 오류만 실패로 본다(비회원 401·403 은 종전대로 안 그림)
    setFailed(!res || res.status >= 500)
    if (res?.ok) setData(await res.json())
  }, [api])
  useEffect(() => { void load() }, [load])

  // 정규권 판매 안내 — 참가신청 상태와 무관하게 회원 전원(2026-11-29 운영진)
  const banner = data?.pass_sale_now ? <PassSaleBanner sale={data.pass_sale_now ?? null} base={base} admin={isEditMode && !memberPreview} /> : null
  const wrap = (node: React.ReactNode) => <>{banner}{node}</>
  if (failed && !data) return (
    <SectionCard variant="standalone">
      <p className="font-bold break-keep" style={{ color: 'var(--mm-ink)' }}>참가신청 불러오기 실패.</p>
      <button type="button" onClick={() => void load()} className="mt-8px min-h-11 px-4 rounded-[10px] font-bold text-sm border"
        style={{ borderColor: 'var(--mm-rule)', color: 'var(--mm-ink)', background: 'var(--mm-panel)' }}>다시 시도</button>
    </SectionCard>
  )
  if (!data?.enabled || !data.window || (!data.me && !data.isAdmin)) return banner
  // 경기 달 정규권 판매 중 — 참가신청은 판매 마감 뒤 오픈(2026-11-30 운영진 「정규권 구매가 우선」)
  if (data.window.phase === 'waiting') {
    const until = data.window.hold_until ? new Date(data.window.hold_until) : null
    const untilLabel = until
      ? `${until.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short' })} ${until.toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false })}`
      : null
    return wrap(
      <SectionCard variant="standalone" emphasized>
        <div className="-mx-16px -mt-16px lg:-mx-24px lg:-mt-24px mb-16px px-16px lg:px-24px py-8px flex items-center justify-between gap-8px text-sm font-black"
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>
          <span className="tracking-[0.14em]">MATCHDAY</span><span className="whitespace-nowrap">{dateLabel(data.window.gameDate)}</span>
        </div>
        <h2 className="font-black text-xl leading-tight break-keep" style={{ color: 'var(--mm-ink)' }}>참가신청 오픈 전</h2>
        <p className="text-sm mt-8px break-keep" style={{ color: 'var(--mm-ink-soft)' }}>정규권 판매 마감 후 오픈.</p>
        {untilLabel && <p className="text-sm mt-4px break-keep" style={{ color: 'var(--mm-ink-soft)' }}>판매 마감 <b className="whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{untilLabel}</b></p>}
      </SectionCard>
    )
  }
  // 이번 주인데 신청 기간이 끝났으면(경기일) 참/불 대신 UPCOMING 만 — 종전엔 카드가 통째로 사라졌다(2026-11-26 운영진)
  const closedThisWeek = data.window.phase !== 'open' && !!data.window.opensAt
  if (data.window.phase !== 'open' && !closedThisWeek) return banner
  // 경기일 오전 9시(KST)부터는 UPCOMING 카드를 내린다(2026-12-05 운영진 — 경기가 시작되면 「다가오는 경기」가 아니다).
  //   다음 주 카드는 월요일 0시에 다시 열린다. 정규권 판매 띠(banner)는 그대로 둔다.
  if (closedThisWeek && upcomingOver(data.window.gameDate)) return banner
  const win = data.window
  const open = win.phase === 'open'
  const yes = (data.entries ?? []).filter(e => e.answer === 'yes')
  const counts = countByKind(yes)
  const me = data.me
  const myTeam = me?.placed_team_id ? data.teams?.find(t => t.id === me.placed_team_id) ?? null : null
  const over = yes.length > data.capacity
  // 배치된 비정규·게스트는 「참」은 그대로(이미 참) · 「불」로 취소는 본인이 할 수 있다(티켓 자동 반환, 2026-11-09 운영진).
  const locked = !!me?.placed_team_id && me.kind !== 'regular'
  // 티켓이 없어도 포인트가 티켓값 이상이면 배치 때 자동 발행(2026-11-10 운영진)
  const canPayByPoints = data.ticket_price != null && (data.my_balance ?? 0) >= data.ticket_price

  async function answer(a: 'yes' | 'no') {
    if (a === 'no' && locked && !confirm(`이번 주 참가를 취소할까요?\n팀 배치가 풀리고${me?.kind === 'non_regular' ? ', 쓴 비정규 티켓 1장은 내 월렛에 그대로 남아요(다음에 쓸 수 있어요)' : ''}.`)) return
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    try {
      const res = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answer: a }) })
      const j = await res.json().catch(() => ({}))
      if (res.status === 402 && j.code === 'need_points') {
        track('home_click', { what: 'rsvp_need_points' })
        setChargeGuide({ purpose: '비정규 참가 1회', price: j.price, balance: j.balance, bank: j.bank ?? null, auto_charge: !!j.auto_charge, bonus_min: j.bonus_min, bonus_pct: j.bonus_pct })
        return
      }
      if (!res.ok) { toast.error(j.error ?? '저장하지 못했어요'); return }
      // 처음 「참」일 때만 — 이미 참이었으면 자리가 늘지 않는다
      let landed: (() => void) | null = null
      if (a === 'yes' && me?.answer !== 'yes') {
        const target = ballGridRef.current?.children[yes.length] as HTMLElement | undefined
        if (yesBtnRef.current && target) landed = await flyBall(yesBtnRef.current, target)
      }
      if (a === 'yes') setYesDraw(n => n + 1)
      toast.success(a === 'yes' ? (j.ticket_bought ? '참가 완료 · 티켓 1장 구매' : '참가 완료') : j.ticket_returned ? '참가 취소 · 티켓은 월렛에 남음' : '불참 완료')
      await load()
      landed?.()   // 새 화면(주황 공)이 그려진 뒤에 날아온 공을 걷는다
    } finally { setBusy(false); inFlight.current = false }
  }

  const btn = (a: 'yes' | 'no') => {
    const on = me?.answer === a
    return {
      background: on ? (a === 'yes' ? 'var(--mm-yellow)' : 'var(--mm-ink)') : 'var(--mm-panel)',
      // 고르기 전에도 참 = 초록 · 불 = 빨강으로 표시(바탕은 칠하지 않음) — 2026-11-09 운영진
      color: on ? (a === 'yes' ? 'var(--mm-black)' : 'var(--mm-panel)') : (a === 'yes' ? '#047857' : 'var(--mm-live-bg)'),
      border: `2px solid ${on ? (a === 'yes' ? 'var(--mm-black)' : 'var(--mm-ink)') : (a === 'yes' ? '#04785766' : 'color-mix(in srgb, var(--mm-live-bg) 40%, transparent)')}`,
    }
  }

  // 대기명단까지 전부 팀에 배치되면 참/불 대신 UPCOMING EVENT 바로가기(2026-11-26 운영진 — 마감 없이 명단만 보면 된다)
  // 2026-12-02 운영진: 배치 여부가 아니라 「참」 신청자가 정원(18명)에 닿으면 UPCOMING — 비정규가 대기명단에 있어도 신청자로 센다.
  //   그 전에는 신청 기간(토요일 0시 전까지) 내내 농구공 참/불 카드가 기본이다.
  const allPlaced = data.capacity > 0 && yes.length >= data.capacity
  // ⚠ 아직 답하지 않은 회원에게는 참/불을 그대로 보인다(2026-12-01 — 정규 몇 명이 「참」으로 자동 배치되는 순간
  //   모두에게 UPCOMING 으로 바뀌어 나머지 회원이 참/불을 못 눌렀다).
  const answered = !me || me.answer != null
  if (closedThisWeek || (allPlaced && answered && !showVote)) {
    return wrap(
      <SectionCard variant="standalone" emphasized>
        <Link href={`${base}/rsvp`} onClick={() => track('home_click', { what: 'rsvp_upcoming' })} className="mm-press flex items-center gap-16px -m-1 p-4px">
          <span className="flex-1 min-w-0">
            <span className="block text-xs font-black tracking-[0.14em]" style={{ color: 'var(--mm-muted)' }}>UPCOMING EVENT</span>
            <span className="block font-black text-xl leading-tight mt-4px" style={{ color: 'var(--mm-ink)' }}>{dateLabel(win.gameDate)} 참가 명단</span>
            <span className="block text-sm mt-4px" style={{ color: 'var(--mm-ink-soft)' }}>
              {myTeam ? <>내 팀 <b style={{ color: 'var(--mm-ink)' }}>{myTeam.name}</b> · </> : null}참가 {yes.length}명 · {allPlaced ? '팀 배치 완료' : '팀 배치 중'}
            </span>
          </span>
          <ChevronRight size={22} aria-hidden style={{ color: 'var(--mm-ink)' }} />
        </Link>
        {me && !closedThisWeek && (
          <button type="button" onClick={() => { track('home_click', { what: 'rsvp_change' }); setShowVote(true) }} className="mm-press mt-8px min-h-9 text-xs font-bold underline underline-offset-4" style={{ color: 'var(--mm-muted)' }}>
            참·불 바꾸기
          </button>
        )}
      </SectionCard>
    )
  }

  return wrap(
    <SectionCard variant="standalone" emphasized>
      {/* MATCHDAY 머리띠(2026-11-27 운영진 — 체육관 스킨) */}
      <div className="-mx-16px -mt-16px lg:-mx-24px lg:-mt-24px mb-16px px-16px lg:px-24px py-8px flex items-center justify-between gap-8px text-sm font-black"
        style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>
        <span className="tracking-[0.14em]">MATCHDAY</span><span className="whitespace-nowrap">{dateLabel(win.gameDate)}</span>
      </div>
      <div className="flex items-start justify-between gap-8px flex-wrap">
        <div>
          <h2 className="font-black text-xl leading-tight mt-4px" style={{ color: 'var(--mm-ink)' }}>
            {open ? `이번 주 ${dateLabel(win.gameDate)} 나오나요?` : `${dateLabel(win.gameDate)} 참가 명단`}
          </h2>
        </div>
      </div>
      {/* 정원 칸(인벤토리) — 공 하나 = 한 자리(2026-11-24 운영진). 주황 농구공 = 참석 · 검정 농구공 = 남은 자리.
          종전 검정·노랑 네모는 검정이 오히려 빈 칸처럼 보였다. 정원을 넘으면 넘친 공에 빨간 테. */}
      {(() => {
        const capN = data.capacity ?? yes.length
        const cap = Math.max(capN, yes.length)
        const left = Math.max(0, capN - yes.length)
        return (
          <div className="mt-16px lg:w-1/2 lg:mx-auto">
            <div ref={ballGridRef} className="grid grid-cols-9 gap-4px" role="img" aria-label={`참 ${yes.length}명, 남은 자리 ${left}`}>
              {Array.from({ length: cap }, (_, i) => <Ball key={i} on={i < yes.length} over={i >= capN} />)}
            </div>
            <div className="mt-8px flex flex-wrap gap-x-16px gap-y-4px text-xs" style={{ color: 'var(--mm-muted)' }}>
              <span className="inline-flex items-center gap-4px whitespace-nowrap"><span className="w-3.5 inline-block"><Ball on /></span>참석 {yes.length}</span>
              <span className="inline-flex items-center gap-4px whitespace-nowrap"><span className="w-3.5 inline-block"><Ball on={false} /></span>남은 자리 {left}</span>
              <span className="whitespace-nowrap">정규 {counts.regular} · 비정규 {counts.non_regular} · 게스트 {counts.guest}</span>
            </div>
          </div>
        )
      })()}

      {me && (
        <>
          <div className="grid grid-cols-2 gap-8px mt-16px lg:w-1/2 lg:mx-auto">{/* PC 는 위 농구공 칸과 같은 폭(2026-12-26) */}
            <button ref={yesBtnRef} type="button" disabled={busy || !open || locked} onClick={() => { track('home_click', { what: 'rsvp_yes' }); answer('yes') }}
              className="mm-press min-h-14 text-lg font-black inline-flex items-center justify-center gap-1.5 disabled:opacity-60" style={btn('yes')}>
              {yesDraw > 0 ? <DrawCheck key={yesDraw} size={20} strokeWidth={2} /> : <Check size={20} aria-hidden />}참
            </button>
            {/* 정규권이 없는 사람(비정규)은 「불」을 누를 일이 없다 — 나올 때만 「참」(2026-11-15 운영진).
                「참」을 눌러 둔 뒤 취소할 때만 「불」이 살아난다. */}
            <button type="button" disabled={busy || !open || (me.kind !== 'regular' && me.answer !== 'yes')} onClick={() => { track('home_click', { what: 'rsvp_no' }); answer('no') }}
              title={me.kind !== 'regular' && me.answer !== 'yes' ? '비정규는 나올 때만 「참」을 눌러요' : undefined}
              className="mm-press min-h-14 text-lg font-black inline-flex items-center justify-center gap-1.5 disabled:opacity-60" style={btn('no')}>
              <X size={20} aria-hidden />불
            </button>
          </div>
          <p className="text-xs mt-8px whitespace-pre-line break-keep lg:w-1/2 lg:mx-auto" style={{ color: 'var(--mm-ink-soft)' }}>
            {myTeam ? <>✅ <b style={{ color: 'var(--mm-ink)' }}>{myTeam.name}</b> 배치 완료.{open ? (locked && me.kind === 'non_regular' ? ' 불참 시 「불」. 티켓은 월렛에 남음.' : ' 불참 시 「불」 클릭.') : ''}</>
              : me.answer === 'yes'
                ? (me.kind === 'regular' ? '정규권 확인. 팀 배치 대기 중.'
                  : me.kind === 'guest' ? '대기명단 등록.\n게스트비는 같은 통장으로.'
                    : me.tickets_left > 0 ? `대기명단 등록.\n티켓 ${me.tickets_left}장 보유.`
                      : canPayByPoints ? `대기명단 등록.\n배치 때 ${(data.ticket_price ?? 0).toLocaleString()}P 차감.`
                        : null)
                : me.answer === 'no' ? '불참 완료. 신청 기간 안 변경 가능.'
                  : open ? (me.kind === 'regular' ? '정규 멤버는 참·불 필수.' : '비정규는 나올 때만 「참」.') : '이번 주 미응답.'}
          </p>
          {me.kind === 'non_regular' && me.month_team_id && (() => {
            // 정규권은 운영진이 판매를 열 때만(130, 2026-11-10 운영진)
            const ps = data.pass_sale
            const selling = ps?.state === 'open' && ps.sold < ps.capacity
            return (
              <p className="text-sm font-bold mt-4px px-16px py-8px break-keep" style={{ background: 'var(--mm-yellow-soft)', border: '1px solid var(--mm-yellow-strong)', color: 'var(--mm-ink)' }}>
                이번 달 {data.teams?.find(t => t.id === me.month_team_id)?.name ?? ''}팀 정규인데 정규권이 없어요.{' '}
                {selling ? <>정규권 판매 중이에요(남은 자리 {ps!.capacity - ps!.sold}). <Link href={`${base}/wallet`} className="underline underline-offset-2">정규권 사기</Link></>
                  : '정규권 판매 열리면 구매 가능.'}
              </p>
            )
          })()}
          {/* 포인트 부족은 「참」을 누르기 전에 미리 — 입금만 하면 자동 충전(2026-11-10 운영진) */}
          {me.kind === 'non_regular' && !me.month_team_id && me.tickets_left === 0 && !canPayByPoints && !myTeam && me.answer !== 'no' && (
            <div className="text-sm mt-4px px-16px py-8px break-keep space-y-4px" style={{ background: 'var(--mm-yellow-soft)', border: '1px solid var(--mm-yellow-strong)', color: 'var(--mm-ink)' }}>
              {/* 핵심만 두 줄(2026-11-15 CEO) — 「모임통장」 같은 통장 이름은 화면에 박지 않는다 */}
              <div className="font-bold">포인트 부족 · {(data.ticket_price ?? 0).toLocaleString()}P 필요</div>
              {data.auto_charge ? (
                <>
                  <div>본인 이름 입금 시 1분 안 자동 충전.</div>
                  <div>다른 이름 입금은 자동 충전 안 됨.</div>
                  {data.wallet_bank && (
                    <div className="flex items-center justify-between gap-8px flex-wrap">
                      <span className="font-bold">{data.wallet_bank}</span>
                      <button type="button" onClick={() => {
                        const digits = data.wallet_bank!.match(/[\d-]{8,}/)?.[0] ?? data.wallet_bank!
                        navigator.clipboard?.writeText(digits).then(() => toast.success('계좌번호를 복사했어요'), () => {})
                      }} className="mm-press inline-flex items-center gap-1 min-h-9 pr-2 text-sm font-bold underline underline-offset-2">계좌번호 복사</button>
                    </div>
                  )}
                </>
              ) : <Link href={`${base}/wallet`} className="font-bold underline underline-offset-2">충전하기</Link>}
            </div>
          )}
        </>
      )}

      {/* 팀별 현황은 홈에서 뺐다(2026-11-09 운영진 — 홈 카드가 너무 길었다). 「신청 현황 보기」 화면에서 본다. */}

      <div className="mt-8px flex items-center justify-between gap-8px flex-wrap">
        {me && open && (
          <button type="button" onClick={() => { track('home_click', { what: 'rsvp_guest' }); setGuestOpen(true) }}
            className="mm-press inline-flex items-center gap-1 min-h-11 text-sm font-bold underline underline-offset-4 whitespace-nowrap" style={{ color: 'var(--mm-ink-soft)' }}>
            <UserPlus size={15} aria-hidden />게스트 신청
          </button>
        )}
        {over && <span className="text-xs font-bold" style={{ color: 'var(--mm-live-bg)' }}>정원 초과 · 팀장·총무 협의</span>}
        {/* 홈은 내 신청만 — 팀별 현황은 「신청 현황」 화면(회원 보기 전용 · 어드민만 배치·수정, 2026-11-09 운영진) */}
        <Link href={`${base}/rsvp`} onClick={() => track('home_click', { what: 'rsvp_board' })} className="mm-press ml-auto inline-flex items-center gap-1 min-h-11 text-sm font-black" style={{ color: 'var(--mm-ink)' }}>
          {data.isAdmin && !memberPreview ? '신청 현황 · 팀 배치' : '신청 현황 보기'} <ChevronRight size={16} aria-hidden />
        </Link>
      </div>
      {me && <GuestRequestSheet leagueId={leagueId} open={guestOpen} onClose={() => setGuestOpen(false)} onDone={load} pool={data.guest_pool ?? []} guestPrice={data.guest_price ?? null} myBalance={data.my_balance ?? null} />}
      <ChargeGuideSheet guide={chargeGuide} onClose={() => setChargeGuide(null)} walletHref={`${base}/wallet`} />
    </SectionCard>
  )
}

type SaleNow = NonNullable<RsvpRes['pass_sale_now']>
const kstLabel = (iso: string) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** 홈 정규권 판매 띠 — 판매 중이면 남은 자리·마감, 예정이면 여는 시각, 이미 샀으면 「구매 완료」.
 *  안 산 사람(2026-11-29 운영진): 포인트 충분 → 바로 「사기」 · 모자라면 최소 입금액 + 보너스 기준 이상 충전 권유 + 계좌 복사 */
// 운영진(admin)에게는 판매 현황(N/정원)과 「신청 현황」 단추를 같이 — 홈의 운영진 판매 알림 줄과 합쳤다(2026-11-30 운영진)
function PassSaleBanner({ sale, base, admin = false }: { sale: SaleNow; base: string; admin?: boolean }) {
  const mon = `${Number(sale.month.slice(5, 7))}월`
  const left = Math.max(0, sale.capacity - sale.sold)
  const open = sale.state === 'open'
  const soldOut = open && left === 0
  const won = (n: number) => `${n.toLocaleString()}원`
  const buyable = open && !soldOut && !sale.mine
  const short = buyable && sale.shortfall > 0
  // 보너스 기준 이상 권유 — 모자란 금액이 기준보다 작으면 기준 금액으로
  const bonusMin = sale.bonus_min ?? 0
  const suggest = bonusMin > 0 ? Math.max(sale.shortfall, bonusMin) : sale.shortfall
  const bonus = bonusMin > 0 && suggest >= bonusMin ? Math.floor(suggest * sale.bonus_pct / 100) : 0
  const dark = !sale.mine
  return (
    <div className="mb-24px px-16px py-16px break-keep"
      style={{ background: dark ? '#1d2738' : 'var(--mm-panel)', color: dark ? '#fff' : 'var(--mm-ink)', border: '2px solid #c9a227', borderRadius: 'var(--mm-radius-card)' }}>
      <Link href={`${base}/wallet`} onClick={() => track('home_click', { what: 'pass_banner' })} className="mm-press flex items-center gap-16px">
        <span className="flex-1 min-w-0">
          <span className="block text-xs font-black tracking-[0.12em]" style={{ color: '#c9a227' }}>정규권 {open ? (soldOut ? '매진' : '판매 중') : '판매 예정'}</span>
          <span className="block font-black text-base leading-tight mt-4px">
            {sale.mine ? `${mon} 정규권 구매 완료` : open ? (soldOut ? `${mon} 정규권 매진` : `${mon} 정규권 · 남은 자리 ${left}/${sale.capacity}`) : `${mon} 정규권 · ${kstLabel(sale.opens_at)} 판매 시작`}
          </span>
          {(buyable || (admin && open)) && <span className="block text-xs mt-4px opacity-80">마감 {kstLabel(sale.closes_at)}</span>}
        </span>
        {buyable && !short && (
          <span className="shrink-0 px-16px py-8px text-sm font-black" style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}>사기</span>
        )}
        <ChevronRight size={18} aria-hidden className="shrink-0" />
      </Link>
      {admin && open && (
        <div className="mt-8px pt-8px flex items-center justify-between gap-8px flex-wrap text-sm"
          style={{ borderTop: dark ? '1px solid rgba(255,255,255,0.18)' : '1px solid var(--mm-rule)' }}>
          <span className="font-bold whitespace-nowrap">운영진 · 판매 {sale.sold}/{sale.capacity}명</span>
          <Link href={`${base}/wallet?tab=admin#pass`} onClick={() => track('home_click', { what: 'pass_banner_admin' })} className="mm-press inline-flex items-center gap-0.5 min-h-11 px-3 font-black whitespace-nowrap"
            style={{ border: '1px solid #c9a227', borderRadius: 'var(--mm-radius-ctl)' }}>
            신청 현황<ChevronRight size={15} aria-hidden />
          </Link>
        </div>
      )}
      {buyable && !short && (
        <p className="text-sm mt-8px opacity-90">
          {sale.need === 0 ? '운영진 무료.' : `포인트 충분 · ${sale.need.toLocaleString()}P 차감${sale.discount ? `(티켓 할인 ${sale.discount.toLocaleString()}P)` : ''}.`}
        </p>
      )}
      {short && (
        <div className="mt-8px pt-8px space-y-4px text-sm" style={{ borderTop: '1px solid rgba(255,255,255,0.18)' }}>
          <div className="font-black">포인트 부족 · 최소 {won(sale.shortfall)} 입금</div>
          <div className="opacity-90">잔액 {sale.balance.toLocaleString()}P · 정규권 {sale.need.toLocaleString()}P{sale.discount ? `(티켓 할인 반영)` : ''}</div>
          {bonus > 0 && (
            <div className="font-bold" style={{ color: '#f3d36b' }}>
              {won(bonusMin)} 이상 충전 시 {sale.bonus_pct}% 보너스 · {won(suggest)} → {(suggest + bonus).toLocaleString()}P
            </div>
          )}
          <div className="opacity-90">본인 이름 입금 시 1분 안 자동 충전.</div>
          <div className="opacity-90">다른 이름 입금은 자동 충전 안 됨.</div>
          {sale.bank && (
            <div className="flex items-center justify-between gap-8px flex-wrap">
              <span className="font-bold">{sale.bank}</span>
              <button type="button" onClick={() => {
                const digits = sale.bank!.match(/[\d-]{8,}/)?.[0] ?? sale.bank!
                navigator.clipboard?.writeText(digits).then(() => toast.success('계좌번호 복사'), () => {})
              }} className="mm-press inline-flex items-center min-h-9 pr-2 text-sm font-bold underline underline-offset-2">계좌번호 복사</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** 참 버튼 → 내 자리 공으로 날아가는 주황 공(포물선 + 착지 통통). 움직임 줄이기 설정이면 건너뛴다 */
async function flyBall(from: HTMLElement, to: HTMLElement): Promise<(() => void) | null> {
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect()
  const size = Math.max(14, b.width)
  const sx = a.left + a.width / 2 - size / 2, sy = a.top + a.height / 2 - size / 2
  const ex = b.left + b.width / 2 - size / 2, ey = b.top + b.height / 2 - size / 2
  const peak = Math.min(sy, ey) - 70
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  el.style.cssText = `position:fixed;left:0;top:0;width:${size}px;height:${size}px;z-index:9999;pointer-events:none;will-change:transform`
  el.innerHTML = '<svg viewBox="0 0 24 24" width="100%" height="100%"><circle cx="12" cy="12" r="10.5" fill="#F08A24" stroke="#7A3B0C" stroke-width="1.2"/><g fill="none" stroke="#7A3B0C" stroke-width="1.2"><path d="M1.5 12h21M12 1.5v21"/><path d="M5 4.5c3 2.2 3 12.8 0 15M19 4.5c-3 2.2-3 12.8 0 15"/></g></svg>'
  document.body.appendChild(el)
  const t = (x: number, y: number, s: number, r: number) => `translate(${x}px, ${y}px) scale(${s}) rotate(${r}deg)`
  try {
    await el.animate([
      { transform: t(sx, sy, 1.8, 0), offset: 0, easing: 'cubic-bezier(.2,.7,.4,1)' },
      { transform: t((sx + ex) / 2, peak, 1.4, 270), offset: 0.45, easing: 'cubic-bezier(.6,0,.8,.4)' },
      { transform: t(ex, ey, 1, 540), offset: 0.85, easing: 'ease-out' },
      { transform: t(ex, ey - size * 0.35, 1, 560), offset: 0.93, easing: 'ease-in' },
      { transform: t(ex, ey, 1, 580), offset: 1 },
    ], { duration: 850, fill: 'forwards' }).finished
  } catch { /* 애니메이션 미지원이면 그냥 넘어간다 */ }
  // 날아온 공은 그 자리에 둔다 — 새 화면이 그려진 뒤 호출부가 걷는다(빈 검정 공이 잠깐 보이지 않게)
  return () => el.remove()
}

/** 농구공 한 개 — on = 주황(참석) · off = 검정(남은 자리) */
function Ball({ on, over = false }: { on: boolean; over?: boolean }) {
  const fill = on ? '#F08A24' : '#2A2622'
  const line = on ? '#7A3B0C' : '#5C5650'
  return (
    <svg viewBox="0 0 24 24" className="block w-full h-auto" aria-hidden>
      <circle cx="12" cy="12" r="10.5" fill={fill} stroke={over ? 'var(--mm-live-bg)' : line} strokeWidth={over ? 2.5 : 1.2} />
      <g fill="none" stroke={line} strokeWidth="1.2">
        <path d="M1.5 12h21M12 1.5v21" />
        <path d="M5 4.5c3 2.2 3 12.8 0 15M19 4.5c-3 2.2-3 12.8 0 15" />
      </g>
    </svg>
  )
}

/** 경기일 오전 9시(KST)가 지났는가 — 지났으면 홈의 UPCOMING 카드를 내린다. */
const UPCOMING_HIDE_HOUR = 9
function upcomingOver(gameDate: string, now = new Date()): boolean {
  const kst = new Date(now.getTime() + 9 * 3600_000)
  const ymd = kst.toISOString().slice(0, 10)
  if (ymd !== gameDate) return ymd > gameDate
  return kst.getUTCHours() >= UPCOMING_HIDE_HOUR
}
