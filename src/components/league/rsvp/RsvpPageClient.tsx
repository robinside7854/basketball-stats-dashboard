'use client'
// 참가신청 현황 화면 (/rsvp, 2026-11-09 운영진) — 회원은 보기 전용, 어드민만 배치·수정. 참/불은 홈 카드에서.
//   신청 받는 곳이 아니라 관리하는 곳이라 「이번 주 나오나요?」 카드는 두지 않는다.
//   어드민: 지난 주·다음 주로 옮겨 보기 · 대기명단(비정규·게스트)을 끌어서 팀 배치(비정규면 이때 티켓 1장, 폰은 팀 고르기) ·
//           정규를 이번 달 팀으로 한 번에 · 게스트비 받음 · 대신 참/불 눌러 주기 · 불참·미응답 명단.
//   정원은 안내만 — 넘쳐도 막지 않는다(팀장·총무 회의).
import { NamePicker } from '@/components/league/ui/SegBoard'
import { useCallback, useEffect, useMemo, useState, useRef } from 'react'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { ChevronDown, ChevronLeft, ChevronRight, Loader2, Wand2 } from 'lucide-react'
import Fold from '@/components/league/ui/Fold'
import SectionCard from '@/components/league/ui/SectionCard'
import EmptyState from '@/components/league/ui/EmptyState'
import { LoginTeaser } from '@/components/league/auth/PersonalDashboard'
import RsvpTeamBoard, { type RsvpAttendance } from './RsvpTeamBoard'
import RsvpShareCard from './RsvpShareCard'
import { countByKind, dateLabel, type RsvpRes } from './rsvpTypes'

/** 아래 두 칸 공용 머리 — 제목 한 줄 + 오른쪽 작은 상태 글자 */
function BoxHead({ title, note, tone = 'muted' }: { title: string; note?: string; tone?: 'muted' | 'live' }) {
  return (
    <div className="flex items-baseline justify-between gap-8px flex-wrap">
      <span className="text-sm font-black" style={{ color: 'var(--mm-ink)' }}>{title}</span>
      {note && <span className="text-xs font-bold" style={{ color: tone === 'live' ? '#047857' : 'var(--mm-muted)' }}>{note}</span>}
    </div>
  )
}

function shift(ymd: string, days: number): string {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}


export default function RsvpPageClient({ leagueId, base, initialDate = null, embedded = false }: { leagueId: string; base: string; initialDate?: string | null; embedded?: boolean }) {
  const [date, setDate] = useState<string | null>(initialDate)
  const { memberPreview } = useLeagueEditMode()
  const [data, setData] = useState<RsvpRes | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [addPid, setAddPid] = useState('')
  const [proxyOpen, setProxyOpen] = useState(false)
  const [guestPid, setGuestPid] = useState('')
  // 훅은 아래 조기 반환(불러오는 중·로그인 안내)보다 위에 둔다 — 아래에 있으면 화면이 바뀔 때 훅 개수가 달라져 React 가 깨진다
  const actInFlight = useRef(false)
  const api = `/api/leagues/${leagueId}/rsvp`

  const load = useCallback(async () => {
    const res = await fetch(date ? `${api}?date=${date}` : api, { cache: 'no-store' }).catch(() => null)
    if (res?.ok) setData(await res.json())
    else setData({ enabled: false, window: null, capacity: 0, me: null })
  }, [api, date])
  useEffect(() => { void load() }, [load])
  // 이번 분기 출석·연속 참석 — 명단 탭과 같은 숫자(roster-cards · 같은 캐시 항목). 회원 화면 줄 오른쪽에만 쓴다.
  const [attendance, setAttendance] = useState<Map<string, RsvpAttendance> | undefined>(undefined)
  useEffect(() => {
    let live = true
    fetch(`/api/leagues/${leagueId}/roster-cards`).then(r => (r.ok ? r.json() : null)).then((j: { players?: { id: string; attendance?: { all?: { streak?: number }; quarter?: { gp: number; rate: number; total?: number } | null } }[] } | null) => {
      if (!live || !j?.players) return
      const m = new Map<string, RsvpAttendance>()
      for (const p of j.players) {
        const q = p.attendance?.quarter
        if (!q) continue
        m.set(p.id, { rate: q.rate, gp: q.gp, total: q.total ?? 0, streak: p.attendance?.all?.streak ?? 0 })
      }
      setAttendance(m)
    }).catch(() => {})
    return () => { live = false }
  }, [leagueId])

  const gameDate = data?.window?.gameDate ?? date
  const entries = useMemo(() => data?.entries ?? [], [data])
  const yes = entries.filter(e => e.answer === 'yes')

  if (!data) return <div className="flex justify-center py-12"><Loader2 className="animate-spin text-[color:var(--mm-muted)]" aria-label="불러오는 중" /></div>
  if (!data.enabled) return <EmptyState title="이 리그는 참가신청을 쓰지 않아요" framed />
  // 일정 탭 안(embedded): 그날 신청 기록이 하나도 없으면 아무것도 그리지 않는다
  if (embedded && (data.entries ?? []).length === 0) return <p className="text-sm py-8px" style={{ color: 'var(--mm-muted)' }}>이 날짜에는 참가신청 기록이 없어요.</p>
  // 신청 현황 화면 — 회원은 보기만, 어드민만 배치·수정(2026-11-09 운영진). 참/불은 홈 카드에서.
  if (!data.me && !data.isAdmin) return <LoginTeaser />
  // 「회원 화면으로 보기」 중이면 운영진 손잡이를 감춘다(2026-11-24 — 남의 참석을 바꿀 수 있었다)
  const admin = !!data.isAdmin && !memberPreview

  async function act(body: Record<string, unknown>, tag: string, ok?: string) {
    if (actInFlight.current) { toast('앞의 변경을 저장하는 중이에요. 잠시 뒤 다시 해 주세요.'); return }   // 끌어 놓기·버튼을 빠르게 연달아 해도 요청이 겹치지 않게(2026-11-10)
    actInFlight.current = true
    track('rsvp_click', { what: tag })
    setBusy(tag)
    try {
      const res = await fetch(`${api}/admin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: gameDate, ...body }) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(j.error ?? '처리하지 못했어요'); return }
      if (j.ticket) toast.success(j.ticket)
      else if (ok) toast.success(ok)
      if (Array.isArray(j.unpaid) && j.unpaid.length > 0) toast.error(`포인트가 모자라 티켓·게스트비를 못 뺀 사람: ${j.unpaid.join(', ')}. 충전한 뒤 일정 탭에서 다시 배치해 주세요.`, { duration: 10000 })
      await load()
    } finally { setBusy(null); actInFlight.current = false }
  }



  // waiting = 정규권 판매 중이라 회원 신청만 잠김(운영진 화면은 그대로) — 마감과 다르다(2026-11-30)
  const waiting = data.window?.phase === 'waiting'
  const closed = !waiting && data.window?.phase !== 'open'
  const locked = !!data.locked
  const over = yes.length > data.capacity
  const unplacedRegular = yes.filter(e => e.kind === 'regular' && !e.placed_team_id && e.suggested_team_id).length
  const counts = countByKind(yes)

  return (
    <div className={`@container space-y-24px`}>
      {!embedded && <div className="flex items-center justify-between gap-8px flex-wrap">
        <h2 className="mm-page-title">
          {admin ? '참가신청' : '신청 현황'}{gameDate ? ` · ${dateLabel(gameDate)}` : ''}
        </h2>
        {admin && gameDate && (
          <div className="inline-flex gap-4px">
            <button type="button" onClick={() => { track('rsvp_click', { what: 'week_prev' }); setDate(shift(gameDate, -7)) }} className="mm-press inline-flex items-center min-h-11 px-2 text-sm font-bold border border-[color:var(--mm-rule)]" style={{ color: 'var(--mm-ink)' }}><ChevronLeft size={16} />지난 주</button>
            <button type="button" onClick={() => { track('rsvp_click', { what: 'week_next' }); setDate(shift(gameDate, 7)) }} className="mm-press inline-flex items-center min-h-11 px-2 text-sm font-bold border border-[color:var(--mm-rule)]" style={{ color: 'var(--mm-ink)' }}>다음 주<ChevronRight size={16} /></button>
          </div>
        )}
      </div>}

      {!gameDate ? (
        <EmptyState title="지금은 열린 참가신청이 없어요" description="매주 월요일 0시 신청 오픈." framed />
      ) : (
        <>

          {/* 회원은 「참가 인원」 상자 대신 한 줄(2026-12-05 「핵심만」 — 홈 카드 공 그림과 같은 숫자를 상자로 또 보였다) */}
          {!admin && (
            <p className="flex flex-wrap items-baseline gap-x-16px gap-y-4px text-sm tabular-nums" style={{ color: 'var(--mm-ink-soft)' }}>
              <span className="whitespace-nowrap font-black text-base" style={{ color: over ? 'var(--mm-live-bg)' : 'var(--mm-ink)' }}>참 {yes.length} / 정원 {data.capacity}</span>
              <span className="whitespace-nowrap">정규 {counts.regular} · 비정규 {counts.non_regular} · 게스트 {counts.guest}</span>
              <span className="whitespace-nowrap">{closed ? '신청 끝' : waiting ? '정규권 판매 후 오픈' : '신청 중'}</span>
            </p>
          )}

          {/* 운영진 = 참가 인원 상자를 맨 위로(2026-12-17 운영진) */}
          {admin && (
            <SectionCard variant="standalone">
              <BoxHead title="참가 인원" note={closed ? '신청 끝' : waiting ? '정규권 판매 후 오픈' : '신청 중'} tone={closed ? 'muted' : 'live'} />
              <div className="mt-8px flex items-baseline gap-8px tabular-nums">
                <span className="font-black text-3xl leading-none" style={{ color: over ? 'var(--mm-live-bg)' : 'var(--mm-ink)' }}>{yes.length}</span>
                <span className="text-base font-bold" style={{ color: 'var(--mm-muted)' }}>/ 정원 {data.capacity}명</span>
              </div>
              <div className="mt-8px text-sm tabular-nums" style={{ color: 'var(--mm-ink-soft)' }}>정규 {counts.regular} · 비정규 {counts.non_regular} · 게스트 {counts.guest}</div>
              {over && <p className="text-xs font-bold mt-4px" style={{ color: 'var(--mm-live-bg)' }}>정원 초과 · 팀장·총무 협의.</p>}
              {locked && <p className="text-xs font-bold mt-4px" style={{ color: 'var(--mm-ink-soft)' }}>기록 시작 · 명단 수정 불가.</p>}
              {admin && !locked && (
                <div className="mt-16px space-y-8px">
                  {unplacedRegular > 0 && (
                    <button type="button" disabled={busy === 'bulk'} onClick={() => act({ action: 'place_suggested' }, 'bulk', `정규 ${unplacedRegular}명을 이번 달 팀으로 배치했어요`)}
                      className="mm-press w-full min-h-11 text-sm font-black inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-black)', borderRadius: 'var(--mm-radius-ctl)' }}>
                      <Wand2 size={16} aria-hidden />정규 {unplacedRegular}명을 이번 달 팀(★)으로 한 번에
                    </button>
                  )}
                </div>
              )}
            </SectionCard>

          )}

          {/* 팀별 현황 — 단톡방 공지 캡처와 같은 모양(색 점 · 팀명 · 인원 · 이름 · 포지션). 어드민은 색 점으로 유니폼 색을 고른다. */}
          <RsvpTeamBoard leagueId={leagueId} gameDate={gameDate} teams={data.teams ?? []} yes={yes} entries={entries} admin={admin && !locked} onChanged={load}
            myGuestIds={data.me?.my_guest_ids ?? []} canCancelGuests={data.window?.phase === 'open'} adminVote closed={closed} attendance={admin ? undefined : attendance} />

          {/* 단톡방 공유 — 팀은 분기 순위 순, 팀 이름 아래 분기 성적(2026-11-11 운영진). 어드민만. */}
          {admin && <RsvpShareCard gameDate={gameDate} teams={data.teams ?? []} entries={entries} standings={data.standings ?? null} />}

          {/* 대신 「참」 넣기 — 드문 일이라 평소 접힘(2026-12-17 운영진) · 운영진에게만 */}
          {admin && !locked && (
              <SectionCard variant="standalone">
                <button type="button" aria-expanded={proxyOpen} onClick={() => { setProxyOpen(o => !o); track('rsvp_click', { what: proxyOpen ? 'proxy_close' : 'proxy_open' }) }}
                  className="w-full min-h-11 flex items-center justify-between gap-2 text-left">
                  <span className="min-w-0 break-keep">
                    <span className="font-black text-base" style={{ color: 'var(--mm-ink)' }}>대신 「참」 넣기</span>
                    <span className="ml-8px text-xs whitespace-nowrap" style={{ color: 'var(--mm-muted)' }}>비정규 · 지난 게스트</span>
                  </span>
                  <ChevronDown size={18} aria-hidden className="shrink-0 transition-transform" style={{ transform: proxyOpen ? 'rotate(180deg)' : undefined, color: 'var(--mm-muted)' }} />
                </button>
                <Fold open={proxyOpen}>
                <p className="text-xs mt-4px break-keep" style={{ color: 'var(--mm-muted)' }}>비정규만 · 정규는 팀 카드의 V/X</p>
                {/* 고르기 상자 대신 이름 칩(2026-12-08 운영진 「드롭다운 지양」) — 고른 뒤 아래 단추 */}
                <div className="mt-8px space-y-8px">
                  {/* 후보 = 답 안 한 비정규 + 「불」로 바뀐 비정규(운영진 취소·본인 불 — 다시 참으로 되돌릴 수 있게 · 표시는 이름만, 2026-12-16 운영진) */}
                  {(() => { const cands = [
                      ...(data.unanswered ?? []).filter(u => u.kind === 'non_regular').map(u => ({ player_id: u.player_id, name: u.name })),
                      ...entries.filter(e => e.kind === 'non_regular' && e.answer === 'no').map(e => ({ player_id: e.player_id, name: e.name })),
                    ].sort((a, b) => a.name.localeCompare(b.name, 'ko')); return cands.length === 0
                    ? <p className="text-xs" style={{ color: 'var(--mm-muted)' }}>넣을 비정규가 없어요</p>
                    : <NamePicker ariaLabel="참으로 넣을 사람" allowClear value={addPid} onChange={setAddPid}
                        items={cands.map(u => ({ key: u.player_id, label: u.name }))} /> })()}
                  <button type="button" disabled={!addPid || busy === 'add'}
                    onClick={async () => { await act({ action: 'set_answer', playerId: addPid, answer: 'yes' }, 'add', '참으로 넣었어요 — 대기명단에서 팀에 끌어다 놓으세요'); setAddPid('') }}
                    className="mm-press min-h-11 px-4 text-sm font-black disabled:opacity-50" style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-ctl)' }}>참으로 넣기</button>
                </div>
                {(data.guest_pool ?? []).length > 0 && (
                  <>
                    <div className="mt-16px text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>지난 게스트 다시 넣기 <span className="font-normal" style={{ color: 'var(--mm-muted)' }}>한 번 배치된 게스트</span></div>
                    <div className="mt-8px space-y-8px">
                      <NamePicker ariaLabel="다시 넣을 게스트" allowClear value={guestPid} onChange={setGuestPid}
                        items={(data.guest_pool ?? []).map(g => ({ key: g.player_id, label: `${g.name}${g.inviter_label ? ` · ${g.inviter_label.replace(/ 초대$/, '')} 게스트` : ''}` }))} />
                      <button type="button" disabled={!guestPid || busy === 'guest'}
                        onClick={async () => { await act({ action: 'guest_again', playerId: guestPid }, 'guest', '대기명단에 넣었어요'); setGuestPid('') }}
                        className="mm-press min-h-11 px-4 text-sm font-black disabled:opacity-50" style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-ctl)' }}>다시 넣기</button>
                    </div>
                  </>
                )}
                <p className="text-xs mt-8px break-keep" style={{ color: 'var(--mm-muted)' }}>처음 오는 게스트는 부르는 회원이 홈 카드의 <span className="whitespace-nowrap">「게스트 신청」으로</span> 넣어요.</p>
                </Fold>
              </SectionCard>
            )}
        </>
      )}
    </div>
  )
}
