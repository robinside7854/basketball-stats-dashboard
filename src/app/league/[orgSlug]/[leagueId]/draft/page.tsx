'use client'
// 드래프트 — 설정과 진행을 한 화면에서 (2026-12-03 운영진).
//
// 종전엔 화면이 셋이었다(리그 탭 = 준비 · 공유 링크 포털 = 진행 · CEO 콘솔 = 준비). 헷갈려서 하나로 합쳤다.
//   · 위: 「드래프트 설정」 — 어드민(league_user_accounts.role='admin') · CEO 에게만. ① 분기 ② 세션(팀장·참여 선수)
//   · 아래: 진행 화면(DraftPortalClient embedded) — 모두에게.
//       로그인한 어드민 = 총무(준비·추첨·시작), 이 세션 팀장 = 단장(우리 팀 픽), 그 밖 = 관전.
//       코드를 따로 나눠 주지 않는다 — 입장은 로그인으로(`drafts/[draftId]/me`).
// 옛 공유 링크(/draft/<token>)는 이 화면으로 보낸다.
import { useState, useEffect, useCallback } from 'react'
import { useParams } from 'next/navigation'
import { toast } from 'sonner'
import { Settings2, Sparkles } from 'lucide-react'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import DraftSetupStepper from '@/components/league/DraftSetupStepper'
import DraftOpsPanel from '@/components/league/DraftOpsPanel'
import DraftPortalClient from '@/app/draft/[token]/DraftPortalClient'
import { BasketballLoader } from '@/components/league/BasketballIcons'
import type { Quarter } from '@/types/league'

interface Team { id: string; name: string; color: string }

export default function LeagueDraftPage() {
  const { orgSlug, leagueId } = useParams<{ orgSlug: string; leagueId: string }>()
  const { isEditMode, leagueHeaders, openLogin } = useLeagueEditMode()
  const [quarters, setQuarters] = useState<Quarter[]>([])
  const [qid, setQid] = useState<string | null>(null)
  const [draftId, setDraftId] = useState<string | null>(null)
  const [teams, setTeams] = useState<Team[]>([])
  const [loaded, setLoaded] = useState(false)
  const [draftStatus, setDraftStatus] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  async function resetDraft() {
    if (!draftId) return
    const r = await fetch(`/api/admin/leagues/${leagueId}/drafts/${draftId}/reset`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'full' }),
    })
    setConfirmReset(false)
    if (!r.ok) { const d = await r.json().catch(() => ({})); toast.error((d as { error?: string }).error ?? '초기화 실패'); return }
    toast.success('처음 단계로 되돌림')
    setDraftStatus('setup')
    setShowSetup(true)
    void loadDraft()
  }
  const [showSetupRaw, setShowSetup] = useState<boolean | null>(null)

  const loadQuarters = useCallback(async (select?: string) => {
    const qs: Quarter[] = await fetch(`/api/leagues/${leagueId}/quarters`).then(r => r.json()).catch(() => [])
    setQuarters(Array.isArray(qs) ? qs : [])
    if (select) { setQid(select); return }
    // 새로고침해도 보던 분기로(2026-12-03 — 지금 분기로 튕겨 다른 세션의 추첨 대기 화면이 떴다): 주소 ?q= 먼저
    const fromUrl = new URLSearchParams(window.location.search).get('q')
    if (fromUrl && (qs ?? []).some(q => q.id === fromUrl)) { setQid(fromUrl); return }
    // 진행 중인 드래프트가 있는 분기를 먼저(메뉴로 다시 들어와도 그 판으로)
    const live = await Promise.all((qs ?? []).slice(-6).map(q =>
      fetch(`/api/leagues/${leagueId}/drafts/current?quarterId=${q.id}`, { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null)).then(d => (['ready_check', 'lottery_waiting', 'lottery_done', 'in_progress'].includes(d?.draft?.status) ? q.id : null)).catch(() => null)))
    const liveId = live.filter(Boolean).pop()
    if (liveId) { setQid(liveId); return }
    const cur = (qs ?? []).find(q => q.is_current) ?? (qs ?? [])[(qs ?? []).length - 1]
    if (cur) setQid(cur.id)
  }, [leagueId])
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

  const loadDraft = useCallback(async () => {
    if (!qid) return
    const d = await fetch(`/api/leagues/${leagueId}/drafts/current?quarterId=${qid}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null)).catch(() => null) as { draft?: { id: string; status?: string } | null; teams?: Team[] } | null
    setDraftId(d?.draft?.id ?? null)
    setDraftStatus(d?.draft?.status ?? null)
    setTeams(d?.teams ?? [])
    setLoaded(true)
  }, [leagueId, qid])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버에서 읽어 오는 비동기 로드
  useEffect(() => { void loadDraft() }, [loadDraft])

  // 세션이 아직 없을 때만 가끔 다시 본다 — 어드민이 다른 기기에서 세션을 만들면 저절로 나타나게
  useEffect(() => {
    if (draftId) return
    const t = window.setInterval(() => { void loadDraft() }, 15_000)
    return () => window.clearInterval(t)
  }, [draftId, loadDraft])

  // 준비 중인 세션은 상태를 가끔 다시 본다 — 추첨이 시작되면 설정 칸을 바로 숨기려고(2026-12-04 운영진)
  useEffect(() => {
    // 진행 중에도 본다 — 「세션 설정부터 다시」로 돌아오면 설정 칸을 다시 보여야 한다
    if (!draftId || draftStatus === 'completed') return
    const t = window.setInterval(() => { void loadDraft() }, 5_000)
    return () => window.clearInterval(t)
  }, [draftId, draftStatus, loadDraft])

  // 손대지 않았으면 세션이 있을 때 설정 칸을 접는다(진행 화면이 주인공)
  const showSetup = showSetupRaw ?? !draftId

  const q = quarters.find(x => x.id === qid)

  return (
    <div className="space-y-4">
      <div className="mm-draft-hide flex items-center justify-between gap-3 flex-wrap">
        <h1 className="mm-page-title flex items-center gap-2">
          <Sparkles size={24} className="text-[color:var(--mm-yellow-strong)]" aria-hidden /> 드래프트
        </h1>
        {isEditMode && quarters.length > 0 && (
          <div className="flex gap-2 flex-wrap">
            {quarters.map(x => (
              <button key={x.id} onClick={() => { if (x.id !== qid) { setLoaded(false); setQid(x.id) } }}
                className={`px-3.5 min-h-11 rounded-[var(--mm-radius-ctl)] text-sm font-bold border whitespace-nowrap cursor-pointer ${
                  qid === x.id ? 'bg-[color:var(--mm-yellow)] border-[color:var(--mm-yellow)] text-[color:var(--mm-black)]' : 'bg-[color:var(--mm-panel-alt)] border-[color:var(--mm-rule)] text-[color:var(--mm-ink-soft)]'
                }`}>
                {String(x.year).slice(2)}.{x.quarter}Q
              </button>
            ))}
          </div>
        )}
      </div>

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
                onTeamsChanged={loadDraft}
                onSessionChanged={loadDraft}
                editLocked={!!draftStatus && draftStatus !== 'setup' && draftStatus !== 'completed'}
                ops={draftId && draftStatus !== 'completed' ? (
                  <div className="space-y-3">
                    {/* 참가 링크 — 테스트·실전 모두. 받은 사람은 로그인하면 팀장 = 단장, 어드민 = 총무로 들어온다(2026-12-04 운영진) */}
                    <div className="border border-[color:var(--mm-rule)] bg-[color:var(--mm-panel-alt)] p-3 space-y-2">
                      <p className="text-sm text-[color:var(--mm-ink-soft)] break-keep">팀장·운영진에게 보낼 링크.</p>
                      <p className="text-sm text-[color:var(--mm-ink-soft)] break-keep">로그인하면 팀장은 자기 팀으로, 운영진은 총무로 들어와요.</p>
                      <button onClick={() => {
                        const url = `${window.location.origin}/league/${orgSlug}/${leagueId}/draft?q=${qid}`
                        void navigator.clipboard.writeText(url).then(() => toast.success('링크 복사됨'), () => toast.error('복사 실패 · ' + url))
                      }} className="w-full min-h-11 px-3 rounded-[var(--mm-radius-ctl)] text-sm font-bold bg-[color:var(--mm-yellow)] text-[color:var(--mm-black)] cursor-pointer whitespace-nowrap">참가 링크 복사</button>
                    </div>
                    <DraftOpsPanel key={`${qid}:${draftId}:${draftStatus}`} leagueId={leagueId} quarterId={qid} teams={teams} authHeaders={leagueHeaders} />
                    {draftStatus && draftStatus !== 'setup' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border border-[color:var(--mm-rule)] bg-[color:var(--mm-panel-alt)] px-4 py-2">
                        <span className="text-sm text-[color:var(--mm-muted)] break-keep">처음부터 다시 하기</span>
                        {confirmReset ? (
                          <span className="inline-flex gap-2">
                            <button onClick={() => void resetDraft()} className="min-h-11 px-3 text-sm font-bold border border-[color:var(--mm-negative)] text-[color:var(--mm-negative)] cursor-pointer whitespace-nowrap">지명 모두 지우고 초기화</button>
                            <button onClick={() => setConfirmReset(false)} className="min-h-11 px-3 text-sm border border-[color:var(--mm-rule)] cursor-pointer whitespace-nowrap">취소</button>
                          </span>
                        ) : (
                          <button onClick={() => setConfirmReset(true)} className="min-h-11 px-3 text-sm font-bold border border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)] cursor-pointer whitespace-nowrap">처음부터 다시</button>
                        )}
                      </div>
                    )}
                  </div>
                ) : undefined}
              />
            </div>
          )}
        </div>
      )}

      {!loaded ? (
        <div className="flex justify-center py-16"><BasketballLoader /></div>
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
