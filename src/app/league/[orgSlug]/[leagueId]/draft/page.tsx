'use client'
// 드래프트 — 설정과 진행을 한 화면에서 (2026-12-03 운영진).
//
// 종전엔 화면이 셋이었다(리그 탭 = 준비 · 공유 링크 포털 = 진행 · CEO 콘솔 = 준비). 헷갈려서 하나로 합쳤다.
//   · 위: 「드래프트 설정」 — 어드민(league_user_accounts.role='admin') · CEO 에게만. ① 분기 ② 세션(팀장·참여 선수)
//   · 아래: 진행 화면(DraftPortalClient embedded) — 운영진과 이 세션 팀장에게만(2026-12-05 운영진 — 관전 없음.
//       하순위로 뽑힌 걸 본인이 보면 기분 나쁠 수 있다). 로그인한 어드민 = 총무(준비·추첨·시작), 이 세션 팀장 = 단장(우리 팀 픽),
//       그 밖의 회원은 「운영진·팀장 전용」 안내만 본다(서버도 lib/draft/viewGuard.ts 로 막는다).
//       코드를 따로 나눠 주지 않는다 — 입장은 로그인으로(`drafts/[draftId]/me`).
// 옛 공유 링크(/draft/<token>)는 이 화면으로 보낸다.
import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams } from 'next/navigation'
import { Lock, Settings2, Sparkles } from 'lucide-react'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { useOptionalCurrentUser } from '@/contexts/LeagueAuthContext'
import DraftSetupStepper from '@/components/league/DraftSetupStepper'
import DraftOpsPanel from '@/components/league/DraftOpsPanel'
import NextQuarterButton from '@/components/league/NextQuarterButton'
import { SegBoard } from '@/components/league/ui/SegBoard'
import NicknamePanel from '../teams/_components/NicknamePanel'
import DraftPortalClient from '@/app/draft/[token]/DraftPortalClient'
import { BasketballLoader } from '@/components/league/BasketballIcons'
import type { Quarter } from '@/types/league'

interface Team { id: string; name: string; color: string }

export default function LeagueDraftPage() {
  const { orgSlug, leagueId } = useParams<{ orgSlug: string; leagueId: string }>()
  const { isEditMode, leagueHeaders, openLogin } = useLeagueEditMode()
  // 로그인하면 입장 판정을 다시 받는다(잠금 안내 → 진행 화면)
  const userId = useOptionalCurrentUser()?.user?.id ?? null
  const [quarters, setQuarters] = useState<Quarter[]>([])
  const [qid, setQid] = useState<string | null>(null)
  const [draftId, setDraftId] = useState<string | null>(null)
  const [teams, setTeams] = useState<Team[]>([])
  const [loaded, setLoaded] = useState(false)
  const [draftStatus, setDraftStatus] = useState<string | null>(null)
  const [showSetupRaw, setShowSetup] = useState<boolean | null>(null)
  // 서버 판정(운영진·이 분기 팀장만) — login = 로그인 안 함, forbidden = 회원이지만 팀장 아님
  const [access, setAccess] = useState<'ok' | 'login' | 'forbidden'>('ok')

  const loadQuarters = useCallback(async (select?: string) => {
    const qs: Quarter[] = await fetch(`/api/leagues/${leagueId}/quarters`).then(r => r.json()).catch(() => [])
    setQuarters(Array.isArray(qs) ? qs : [])
    if (select) { setQid(select); return }
    // 새로고침해도 보던 분기로(2026-12-03 — 지금 분기로 튕겨 다른 세션의 추첨 대기 화면이 떴다): 주소 ?q= 먼저
    const fromUrl = new URLSearchParams(window.location.search).get('q')
    if (fromUrl && (qs ?? []).some(q => q.id === fromUrl)) { setQid(fromUrl); return }
    // 진행 중인 드래프트가 있는 분기를 먼저(메뉴로 다시 들어와도 그 판으로)
    const scan = await Promise.all((qs ?? []).slice(-6).map(q =>
      fetch(`/api/leagues/${leagueId}/drafts/current?quarterId=${q.id}`, { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null)).then(d => ({ id: q.id, status: (d?.draft?.status ?? null) as string | null })).catch(() => ({ id: q.id, status: null }))))
    const liveId = scan.filter(x => ['ready_check', 'lottery_waiting', 'lottery_done', 'in_progress'].includes(x.status ?? '')).pop()?.id
    if (liveId) { setQid(liveId); return }
    // 팀장은 자기 분기 세션만 열린다 — 준비 중인 세션이 있는 분기로(지금 분기에 세션이 없어도 다음 분기 드래프트에 들어가게)
    const preparing = scan.filter(x => x.status === 'setup').pop()?.id
    const curId = ((qs ?? []).find(q => q.is_current) ?? (qs ?? [])[(qs ?? []).length - 1])?.id
    if (preparing && !scan.some(x => x.id === curId && x.status)) { setQid(preparing); return }
    const cur = (qs ?? []).find(q => q.is_current) ?? (qs ?? [])[(qs ?? []).length - 1]
    if (cur) setQid(cur.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 로그인하면 팀장 분기를 다시 찾는다
  }, [leagueId, userId])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버에서 읽어 오는 비동기 로드
  useEffect(() => { void loadQuarters() }, [loadQuarters])
  // 고른 분기를 주소에 남긴다(새로고침 대비)
  useEffect(() => {
    if (!qid) return
    const u = new URL(window.location.href)
    if (u.searchParams.get('q') === qid) return
    u.searchParams.set('q', qid)
    window.history.replaceState(window.history.state, '', u.toString())
  }, [qid])

  // 마지막으로 받은 세션 판 번호(서버 versionOf) — 주기 확인은 이걸 보내 「바뀐 게 없음」이면 가볍게 끝낸다(2026-12-17 드래프트 전날 점검:
  //   5초마다 전체 정보를 받아 기기마다 DB 를 열 번 넘게 읽었다. 진행 화면의 1.5초 확인과 같은 가벼운 방식으로)
  const versionRef = useRef<string | null>(null)
  const loadDraft = useCallback(async (light = false) => {
    if (!qid) return
    if (light && typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    const lightQs = light && versionRef.current ? `&light=1&v=${encodeURIComponent(versionRef.current)}` : ''
    const res = await fetch(`/api/leagues/${leagueId}/drafts/current?quarterId=${qid}${lightQs}`, { cache: 'no-store' }).catch(() => null)
    // 연결이 잠깐 끊기거나 서버가 한 번 삐끗하면(응답 없음·5xx) 지금 화면을 그대로 둔다(2026-12-12 점검) —
    //   종전엔 진행 화면이 통째로 사라졌다가 15초 뒤 돌아와, 그 사이 차례인 팀장이 자동 지명을 당할 수 있었다.
    if (!res || res.status >= 500) { setLoaded(true); return }
    setAccess(res.status === 401 ? 'login' : res.status === 403 ? 'forbidden' : 'ok')
    const d = (res.ok ? await res.json().catch(() => undefined) : null) as { draft?: { id: string; status?: string } | null; teams?: Team[]; same?: boolean; v?: string } | null | undefined
    if (d === undefined) { setLoaded(true); return }   // 응답이 깨졌으면 이번 결과는 버린다
    if (d?.same) { setLoaded(true); return }           // 바뀐 게 없다 — 지금 화면 그대로
    versionRef.current = d?.v ?? null
    setDraftId(d?.draft?.id ?? null)
    setDraftStatus(d?.draft?.status ?? null)
    setTeams(d?.teams ?? [])
    setLoaded(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- userId 는 로그인 뒤 다시 받기 위한 신호
  }, [leagueId, qid, userId])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버에서 읽어 오는 비동기 로드
  useEffect(() => { void loadDraft() }, [loadDraft])

  // 세션이 아직 없을 때만 가끔 다시 본다 — 어드민이 다른 기기에서 세션을 만들면 저절로 나타나게
  useEffect(() => {
    // 막힌 회원도 가끔 다시 본다 — 운영진이 「참관인 입장」을 켜면 새로고침 없이 열리게(2026-12-14)
    if (access === 'login' || (draftId && access === 'ok')) return
    const t = window.setInterval(() => { void loadDraft(true) }, 15_000)
    return () => window.clearInterval(t)
  }, [draftId, access, loadDraft])

  // 준비 중인 세션은 상태를 가끔 다시 본다 — 추첨이 시작되면 설정 칸을 바로 숨기려고(2026-12-04 운영진)
  useEffect(() => {
    // 진행 중에도 본다 — 「세션 설정부터 다시」로 돌아오면 설정 칸을 다시 보여야 한다
    if (!draftId || draftStatus === 'completed') return
    const t = window.setInterval(() => { void loadDraft(true) }, 5_000)
    return () => window.clearInterval(t)
  }, [draftId, draftStatus, loadDraft])

  // 손대지 않았으면 세션이 있을 때 설정 칸을 접는다(진행 화면이 주인공)
  // 끝난 실전 드래프트는 펼친다 — 「리그에 반영하기」가 접힌 칸 안에 숨지 않게(2026-12-14 운영진 「실수 방지」)
  const showSetup = showSetupRaw ?? (!draftId || draftStatus === 'completed')

  const q = quarters.find(x => x.id === qid)

  return (
    <div className="mm-draft-root mm-arena-skin space-y-4">
      <div className="mm-draft-hide flex items-center justify-between gap-3 flex-wrap">
        <h1 className="mm-page-title flex items-center gap-2">
          <Sparkles size={24} className="text-[color:var(--mm-yellow-strong)]" aria-hidden />
          {/* 분기를 제목에(2026-12-14 — 진행 화면 머리의 「27.1Q 드래프트」와 두 번 나왔다) */}
          <span className="whitespace-nowrap">{q ? `${String(q.year).slice(2)}.${q.quarter}Q 드래프트` : '드래프트'}</span>
        </h1>
      </div>
      {/* 분기 고르기 — 운영진만 · 최근 3분기만(2026-12-14 운영진 「실수 방지」 — 지난 분기 칩이 줄줄이 있어 잘못 누를 수 있었다).
          다음 분기가 아직 없으면 그 옆에 「다음 분기 추가」 */}
      {isEditMode && quarters.length > 0 && (() => {
        const lg = quarters.filter(x => x.kind !== 'tournament').sort((a, b) => a.year - b.year || a.quarter - b.quarter)
        const shown = lg.slice(-3)
        if (q && !shown.some(x => x.id === q.id)) shown.unshift(q)
        const today = new Date().toISOString().slice(0, 10)
        const last = lg[lg.length - 1]
        const needNext = !!last && (!last.start_date || last.start_date <= today)
        return (
          <div className="mm-draft-hide flex items-center gap-2 flex-wrap">
            <span className="mm-arena-light text-sm font-bold text-[color:var(--mm-ink-soft)] whitespace-nowrap">분기</span>
            {/* 추첨~지명 중에는 분기를 못 바꾼다(진행 화면이 다른 분기로 튀지 않게) */}
            <SegBoard ariaLabel="드래프트 분기" value={qid}
              disabled={['ready_check', 'lottery_waiting', 'lottery_done', 'in_progress'].includes(draftStatus ?? '')}
              onChange={id => { if (id !== qid) { setLoaded(false); setQid(id) } }}
              items={shown.map(x => ({ key: x.id, label: `${String(x.year).slice(2)}.${x.quarter}Q` }))} />
            {needNext && <NextQuarterButton leagueId={leagueId} quarters={quarters} authHeaders={leagueHeaders} onCreated={id => { void loadQuarters(id) }} />}
          </div>
        )
      })()}

      {/* 준비 체크~진행 중에는 설정을 아예 숨긴다(2026-12-03 운영진 — 진행 중 실수로 고치지 않게). 준비 단계·끝난 뒤에만 보인다 */}
      {isEditMode && qid && (
        <div className={`${['lottery_waiting', 'lottery_done', 'in_progress'].includes(draftStatus ?? '') ? 'hidden' : ''} mm-draft-hide border border-[color:var(--mm-rule)] rounded-sm overflow-hidden`}>
          <button onClick={() => setShowSetup(!showSetup)}
            className="w-full flex items-center justify-between gap-2 px-4 min-h-12 bg-[color:var(--mm-panel-alt)] cursor-pointer">
            <span className="flex items-center gap-2 text-[color:var(--mm-yellow-strong)] font-bold text-base break-keep">
              <Settings2 size={16} aria-hidden /> 드래프트 설정 · 운영진만
            </span>
            <span className="text-sm text-[color:var(--mm-muted)] whitespace-nowrap">{showSetup ? '접기 ▲' : '펼치기 ▼'}</span>
          </button>
          {showSetup && (
            <div className="p-4 bg-[color:var(--mm-panel)] space-y-4">
              <DraftSetupStepper
                leagueId={leagueId}
                quarters={quarters}
                selectedQid={qid}
                teams={teams}
                authHeaders={leagueHeaders}
                onQuarterCreated={id => { void loadQuarters(id) }}
                onTeamsChanged={() => loadDraft()}
                onSessionChanged={() => loadDraft()}
                editLocked={!!draftStatus && draftStatus !== 'setup' && draftStatus !== 'completed'}
                ops={draftId && draftStatus !== 'completed' ? (
                  <DraftOpsPanel key={`${qid}:${draftId}:${draftStatus}`} leagueId={leagueId} quarterId={qid} teams={teams} authHeaders={leagueHeaders} orgSlug={orgSlug} quarterName={(() => { const q = quarters.find(x => x.id === qid) as (Quarter & { name?: string | null }) | undefined; return q ? (q.name || `${String(q.year).slice(2)}.${q.quarter}Q`) : null })()} />
                ) : undefined}
              />
              {/* 선수 별명 — 드래프트 지명 카드에만 쓰여 명단 편집에서 옮겼다(2026-12-08 운영진) */}
              <NicknamePanel leagueId={leagueId} />
            </div>
          )}
        </div>
      )}

      {!loaded ? (
        <div className="flex justify-center py-16"><BasketballLoader /></div>
      ) : access !== 'ok' ? (
        <div className="text-center py-16 text-[color:var(--mm-ink-soft)] space-y-3">
          <Lock size={32} className="mx-auto text-[color:var(--mm-muted)]" aria-hidden />
          <p className="text-lg font-bold break-keep">{access === 'login' ? '로그인 후 입장' : '운영진·팀장 전용'}</p>
          <p className="text-sm text-[color:var(--mm-muted)] break-keep">
            {access === 'login' ? '팀장·운영진·참관인 모두 로그인.' : '참관인 입장이 꺼져 있어요.'}
          </p>
          {access === 'login' && (
            <button onClick={openLogin}
              className="min-h-11 px-5 rounded-[var(--mm-radius-ctl)] text-sm font-bold bg-[color:var(--mm-yellow)] text-[color:var(--mm-black)] cursor-pointer whitespace-nowrap">로그인</button>
          )}
        </div>
      ) : draftId && qid ? (
        <DraftPortalClient
          key={`${qid}:${draftId}`}
          embedded
          onLogin={openLogin} onStatus={setDraftStatus}
          leagueId={leagueId}
          quarterId={qid}
          draftId={draftId}
          leagueName=""
          orgSlug={orgSlug}
          year={q?.year ?? null}
          quarter={q?.quarter ?? null}
          quarterName={q ? ((q as Quarter & { name?: string | null }).name || `${String(q.year).slice(2)}.${q.quarter}Q`) : null}
        />
      ) : (
        <div className="text-center py-16 text-[color:var(--mm-ink-soft)] space-y-2">
          <p className="text-lg font-bold break-keep">아직 드래프트가 준비되지 않았어요.</p>
          <p className="text-sm text-[color:var(--mm-muted)] break-keep">
            {isEditMode ? '위 「드래프트 설정」에서 세션을 만드세요.' : '운영진이 준비하면 여기에 나타나요.'}
          </p>
        </div>
      )}
    </div>
  )
}
