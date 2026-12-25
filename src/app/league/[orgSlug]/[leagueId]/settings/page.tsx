'use client'
import { SegBoard } from '@/components/league/ui/SegBoard'
import { useClub } from '@/contexts/ClubContext'
import { useState, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { usePendingCharges } from '@/lib/hooks/usePendingCharges'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import { Loader2, Lock, Youtube, Calendar, ChevronRight, Globe, MapPin, Users, Wallet, Shuffle } from 'lucide-react'
import { BasketballLoader } from '@/components/league/BasketballIcons'
import AccountApprovalPanel from '@/components/league/auth/AccountApprovalPanel'
import SignupRateCard from '@/components/league/auth/SignupRateCard'
import InfoTip from '@/components/league/ui/InfoTip'
import ClubOpsForm from '@/components/league/settings/ClubOpsForm'
import type { League } from '@/types/league'

type Quarter = { id: string; year: number; quarter: number; is_current: boolean; start_date: string | null; end_date: string | null }

const CARD = 'scroll-mt-24 bg-[color:var(--mm-panel)] border border-[color:var(--mm-rule)] p-16px sm:p-24px space-y-16px'
const FIELD = 'bg-[color:var(--mm-panel)] border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] rounded-none min-h-11'
const SAVE_BTN = 'mm-press bg-[color:var(--mm-yellow)] text-[color:var(--mm-black)] hover:brightness-95 hover:bg-[color:var(--mm-yellow)] cursor-pointer font-bold rounded-none min-h-11'
// 접는 칸(2026-12-05 운영진 「핵심만」) — 석 달 넘게 안 바꾼 칸은 한 줄 요약만 보이고 눌러야 펼친다.
function FoldCard({ id, icon, title, summary, what, children }: { id: string; icon: React.ReactNode; title: string; summary: string[]; what: string; children: React.ReactNode }) {
  return (
    <details id={id} className={`${CARD} group`} onToggle={e => { if ((e.currentTarget as HTMLDetailsElement).open) track('settings_click', { what: `open_${what}` }) }}>
      <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer min-h-11 flex items-center gap-2">
        {icon}
        <span className="flex-1 min-w-0">
          <span className="block font-black text-lg text-[color:var(--mm-ink)]">{title}</span>
          <span className="block text-xs text-[color:var(--mm-muted)]">
            {/* 값마다 한 덩어리 — 좁으면 「·」 사이에서만 넘어간다(장소 이름·시간이 가운데서 꺾이지 않게) */}
            {summary.map((v, i) => <span key={i}>{i > 0 && ' · '}<span className="whitespace-nowrap">{v}</span></span>)}
          </span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-[color:var(--mm-muted)] transition-transform group-open:rotate-90" aria-hidden />
      </summary>
      {children}
    </details>
  )
}

function segClass(active: boolean) {
  return `min-h-11 py-2 px-3 whitespace-nowrap border text-sm font-bold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--mm-ink)] ${
    active
      ? 'border-[color:var(--mm-ink)] bg-[color:var(--mm-yellow-soft)] text-[color:var(--mm-ink)]'
      : 'border-[color:var(--mm-rule)] bg-[color:var(--mm-panel-alt)] text-[color:var(--mm-muted)] hover:border-[color:var(--mm-ink-soft)]'
  }`
}

export default function LeagueSettingsPage() {
  const params = useParams<{ orgSlug: string; leagueId: string }>()
  const { orgSlug, leagueId } = params
  const chargeCount = usePendingCharges(leagueId)
  const clubFeatures = useClub().features
  const router = useRouter()
  const { isEditMode, isInitialized, leagueHeaders, openLogin } = useLeagueEditMode()

  // 서버 가드 대체 — 편집 모드 확인 후 미인증이면 리그 홈으로 리다이렉트.
  //   로그인 판정이 클라이언트 컨텍스트에 있어 middleware 로는 검증 불가 → 클라이언트 마운트 시점 가드.
  //   isInitialized=true 이후에만 판단 (초기 렌더 flash 방지).
  useEffect(() => {
    if (isInitialized && !isEditMode) {
      track('settings_click', { what: 'nonadmin' })
      router.replace(`/league/${orgSlug}/${leagueId}`)
    }
  }, [isInitialized, isEditMode, orgSlug, leagueId, router])

  const [league, setLeague] = useState<League | null>(null)
  const [loading, setLoading] = useState(true)

  // editable fields
  // 리그 상태·경기 요일·시즌 시작일·시즌 구분은 2026-12-05 운영진 결정으로 이 화면에서 뺐다 —
  //   회원 화면·기능 어디에서도 읽지 않는 값이라 바꿔도 아무 변화가 없었다(DB 값·CEO 콘솔 표시는 그대로).
  const [gamesPerRound, setGamesPerRound] = useState(1)
  const [saving, setSaving] = useState<string | null>(null)

  // 공개/비공개 — 값은 팀에 저장되어 있고(teams.is_public), 이 리그의 소속 팀 값을 그대로 쓴다.
  const [isPublic, setIsPublic] = useState<boolean | null>(null)
  const [savingVisibility, setSavingVisibility] = useState(false)

  // YouTube 채널 핸들 (DB 저장)
  const [ytChannel, setYtChannel] = useState('')


  // 영상 제목의 팀 표기(별칭) — 업로더는 팀명을 줄여 쓴다(`챗지피지기` → `지피티`).
  //   자동 매핑은 여기 등록된 것만 인정한다. 추측해서 붙이면 그럴듯하게 틀린 자리에 조용히 들어간다.
  const [aliases, setAliases] = useState<Array<{ id: string; alias: string; team_id: string; team_name: string }>>([])
  const [aliasTeams, setAliasTeams] = useState<Array<{ id: string; name: string }>>([])
  const [aliasTeamId, setAliasTeamId] = useState('')
  const [aliasText, setAliasText] = useState('')
  const [aliasSaving, setAliasSaving] = useState(false)

  // 고정 대관 — 매주 반복되는 기본 시간·장소·정원. 일정별로 다른 날만 예외로 덮는다.
  const [defTime, setDefTime] = useState('')
  const [defPlace, setDefPlace] = useState('')
  const [defCapacity, setDefCapacity] = useState('')

  // 분기별 팀 이름 — 미라클은 분기마다 팀을 새로 짜고 이름도 바뀐다(3분기 굿모닝 → 4분기 락다운).
  //   여기 비어 있으면 그 분기는 league_teams 의 기본 이름으로 떨어진다. 에러가 안 나서
  //   "옛 이름으로 나온다"는 것을 사람이 눈치채기 전까지 아무도 모른다(2026-09-17).
  //   { quarter_id: { team_id: name } }
  const [qTeamNames, setQTeamNames] = useState<Record<string, Record<string, string>>>({})
  const [editingQTeams, setEditingQTeams] = useState<string | null>(null)
  const [qTeamDraft, setQTeamDraft] = useState<Record<string, string>>({})
  const [savingQTeams, setSavingQTeams] = useState(false)

  // 분기 날짜 범위 관리
  const [quarters, setQuarters] = useState<Quarter[]>([])
  const [editingQuarter, setEditingQuarter] = useState<string | null>(null)
  const [qStartDate, setQStartDate] = useState('')
  const [qEndDate, setQEndDate] = useState('')
  const [savingQuarter, setSavingQuarter] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    const [res, qRes, visRes] = await Promise.all([
      fetch(`/api/leagues/${leagueId}`),
      fetch(`/api/leagues/${leagueId}/quarters`),
      fetch(`/api/leagues/${leagueId}/visibility`),
    ])
    if (res.ok) {
      const data: League = await res.json()
      setLeague(data)
      setGamesPerRound(data.games_per_round)
      setYtChannel(data.youtube_channel ?? '')
      // time 은 DB 에서 초까지 온다('06:00:00') — input[type=time] 은 HH:MM 만 받는다.
      setDefTime((data.default_start_time ?? '').slice(0, 5))
      setDefPlace(data.default_place ?? '')
      setDefCapacity(data.default_capacity != null ? String(data.default_capacity) : '')
    }
    if (qRes.ok) setQuarters(await qRes.json())
    if (visRes.ok) setIsPublic((await visRes.json()).is_public)
    setLoading(false)
  }

  // 별칭 목록 + 팀 목록. 편집 권한 헤더가 필요해 리그 로딩과 분리한다(미인증이면 401 로 조용히 빈 목록).
  async function loadAliases() {
    const [aRes, tRes] = await Promise.all([
      fetch(`/api/leagues/${leagueId}/team-aliases`, { headers: leagueHeaders, cache: 'no-store' }),
      fetch(`/api/leagues/${leagueId}/teams`, { cache: 'no-store' }),
    ])
    if (aRes.ok) setAliases(await aRes.json())
    if (tRes.ok) {
      const rows = (await tRes.json()) as Array<{ id: string; name: string }>
      setAliasTeams(rows)
      setAliasTeamId(prev => prev || rows[0]?.id || '')
    }
  }

  async function addAlias() {
    track('settings_click', { what: 'alias_add' })
    const alias = aliasText.normalize('NFC').trim()
    if (!alias || !aliasTeamId) return
    setAliasSaving(true)
    try {
      const res = await fetch(`/api/leagues/${leagueId}/team-aliases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...leagueHeaders },
        body: JSON.stringify({ team_id: aliasTeamId, alias }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { toast.error(body.error ?? `등록 실패 (${res.status})`, { duration: 6000 }); return }
      setAliasText('')
      await loadAliases()
      toast.success(`'${alias}' 별칭 등록됨`)
    } finally {
      setAliasSaving(false)
    }
  }

  async function removeAlias(id: string, alias: string) {
    track('settings_click', { what: 'alias_remove' })
    const res = await fetch(`/api/leagues/${leagueId}/team-aliases?id=${id}`, {
      method: 'DELETE',
      headers: leagueHeaders,
    })
    if (!res.ok) { toast.error('삭제 실패'); return }
    await loadAliases()
    toast.success(`'${alias}' 별칭 삭제됨`)
  }

  // 분기별 팀 이름 — 전 분기 override 를 한 번에 읽는다(행이 팀 수 × 분기 수라 작다).
  async function loadQuarterTeamNames() {
    const res = await fetch(`/api/leagues/${leagueId}/team-overrides`, { cache: 'no-store' })
    if (!res.ok) return
    const rows = (await res.json()) as Array<{ quarter_id: string; team_id: string; name: string | null }>
    const map: Record<string, Record<string, string>> = {}
    for (const r of rows) {
      if (!r.name) continue
      ;(map[r.quarter_id] ||= {})[r.team_id] = r.name
    }
    setQTeamNames(map)
  }

  /**
   * 한 분기의 팀 이름들을 저장한다. 바뀐 칸만 보낸다.
   *
   * 빈 칸으로 지우면 그 분기는 기본 이름으로 돌아간다 — 지우는 것도 뜻이 있는 조작이라
   * "바뀐 것이 없다"와 구분해서 보낸다.
   */
  async function saveQuarterTeamNames(quarterId: string) {
    const current = qTeamNames[quarterId] ?? {}
    const changed = aliasTeams.filter(t => (qTeamDraft[t.id] ?? '').trim() !== (current[t.id] ?? ''))
    if (changed.length === 0) { setEditingQTeams(null); return }
    track('settings_click', { what: 'quarter_names' })

    setSavingQTeams(true)
    try {
      const failed: string[] = []
      for (const t of changed) {
        const res = await fetch(`/api/leagues/${leagueId}/team-overrides`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...leagueHeaders },
          body: JSON.stringify({ quarter_id: quarterId, team_id: t.id, name: (qTeamDraft[t.id] ?? '').trim() }),
        })
        if (!res.ok) {
          const body = await res.json().catch(() => ({}))
          failed.push(`${t.name}: ${body.error ?? res.status}`)
        }
      }
      await loadQuarterTeamNames()
      if (failed.length > 0) {
        // 일부만 저장된 채로 성공이라고 말하지 않는다.
        toast.error(`${changed.length}개 중 ${failed.length}개 저장 실패`, { description: failed.join('\n'), duration: 10000 })
        return
      }
      setEditingQTeams(null)
      toast.success(`${changed.length}개 팀 이름 저장됨`, { description: '과거 경기는 그때 이름 그대로 남습니다' })
    } finally {
      setSavingQTeams(false)
    }
  }

  // 비공개로 바꿀 때만 확인창을 띄운다 — 지금 이 순간부터 비회원·미승인 회원이 전부 차단된다.
  // 공개로 여는 건 언제든 되돌릴 수 있으니 그냥 바로 적용한다.
  async function setVisibility(next: boolean) {
    if (next === isPublic || savingVisibility) return
    if (!next) {
      const ok = window.confirm(
        '비공개로 전환하면 지금부터 로그인하지 않은 사람은 물론, 아직 승인되지 않은 회원도 경기 기록·명단·순위표를 볼 수 없습니다.\n\n계속할까요?'
      )
      if (!ok) return
    }
    track('settings_click', { what: next ? 'public' : 'private' })
    setSavingVisibility(true)
    const res = await fetch(`/api/leagues/${leagueId}/visibility`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...leagueHeaders },
      body: JSON.stringify({ is_public: next }),
    })
    setSavingVisibility(false)
    if (res.ok) {
      setIsPublic(next)
      toast.success(next ? '공개로 전환했습니다' : '비공개로 전환했습니다')
    } else {
      toast.error('저장 실패')
    }
  }

  async function saveQuarterDates(quarterId: string) {
    track('settings_click', { what: 'quarter_dates' })
    setSavingQuarter(quarterId)
    const res = await fetch(`/api/leagues/${leagueId}/quarters`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...leagueHeaders },
      body: JSON.stringify({ quarterId, start_date: qStartDate || null, end_date: qEndDate || null }),
    })
    setSavingQuarter(null)
    if (res.ok) {
      toast.success('분기 날짜 저장 완료')
      setEditingQuarter(null)
      const qRes = await fetch(`/api/leagues/${leagueId}/quarters`)
      if (qRes.ok) setQuarters(await qRes.json())
    } else {
      toast.error('저장 실패')
    }
  }

  useEffect(() => { load() }, [leagueId])
  // 별칭은 편집 권한이 붙은 뒤에 읽는다 — isInitialized 전에 부르면 헤더가 비어 401 이 난다.
  useEffect(() => {
    if (!isInitialized || !isEditMode) return
    loadAliases()
    loadQuarterTeamNames()
  }, [leagueId, isInitialized, isEditMode])

  async function save(field: string, body: object) {
    track('settings_click', { what: `save_${field}` })
    setSaving(field)
    const res = await fetch(`/api/leagues/${leagueId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    setSaving(null)
    if (res.ok) { toast.success('저장 완료'); load() }
    else {
      const err = await res.json().catch(() => null) as { error?: string } | null
      toast.error('저장 실패', { description: res.status === 401 ? '어드민으로 로그인했는지 확인해 주세요' : err?.error })
    }
  }

  // 정기 일정 + 고정 대관을 한 번에 저장 — 서버는 두 갈래라 차례로 보내고 결과는 한 번만 알린다.
  async function saveScheduleAndVenue() {
    track('settings_click', { what: 'save_schedule' })
    setSaving('schedule')
    const put = (body: object) => fetch(`/api/leagues/${leagueId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    const a = await put({ games_per_round: gamesPerRound })
    const b = a.ok ? await put({
      default_start_time: defTime || null,
      default_place: defPlace.trim() || null,
      default_capacity: defCapacity ? Number(defCapacity) : null,
    }) : null
    setSaving(null)
    const bad = !a.ok ? a : b && !b.ok ? b : null
    if (!bad) { toast.success('저장 완료'); load(); return }
    const err = await bad.json().catch(() => null) as { error?: string } | null
    toast.error('저장 실패', { description: bad.status === 401 ? '어드민으로 로그인했는지 확인해 주세요' : err?.error })
  }

  const scheduleSummary = [
    defPlace.trim() || '장소 없음',
    defTime ? defTime : null,
    `하루 ${gamesPerRound}경기`,
    defCapacity ? `정원 ${defCapacity}명` : null,
  ].filter((v): v is string => !!v)
  const curQ = quarters.find(q => q.is_current) ?? quarters[quarters.length - 1]
  const quarterSummary = curQ
    ? [`${String(curQ.year).slice(2)}.${curQ.quarter}Q`, ...aliasTeams.map(t => qTeamNames[curQ.id]?.[t.id] ?? t.name)]
    : []

  if (loading) return <div className="flex justify-center py-12"><BasketballLoader size={24} /></div>
  if (!league) return null

  if (!isEditMode) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[40vh] gap-16px text-center">
        <Lock size={24} className="text-[color:var(--mm-muted)]" />
        <div>
          <div className="font-bold text-xl text-[color:var(--mm-ink)] break-keep">운영진 전용 화면</div>
          <p className="text-[color:var(--mm-muted)] text-sm mt-4px break-keep">운영진 계정으로 로그인하면 열려요.</p>
        </div>
        <button
          onClick={openLogin}
          className="mm-press px-6 py-2.5 min-h-11 whitespace-nowrap bg-[color:var(--mm-yellow)] text-[color:var(--mm-black)] text-sm font-bold cursor-pointer transition-colors hover:brightness-95"
        >
          운영진 로그인
        </button>
        <Link href={`/league/${orgSlug}/${leagueId}`} className="min-h-11 inline-flex items-center text-sm font-bold underline underline-offset-2 text-[color:var(--mm-ink-soft)]">홈으로</Link>
      </div>
    )
  }

  return (
    // PC: 폼 한 열이 왼쪽에 붙고 오른쪽 절반이 비어 있었다 → 조금 넓혀 가운데로(2026-10-15)
    <div className="space-y-24px max-w-2xl">
      <h2 className="mm-page-title">리그 설정</h2>

      {/* 바로가기 한 줄(2026-12-04 운영진 「세로로 너무 길다」) — 네 개를 아이콘 칸으로 나란히.
          같은 곳으로 가는 입구가 다른 화면에도 있다(명단 탭 편집 · 「나」 월렛 · 드래프트 탭).
          아래 「기본·회원·일정·영상·분기」 바로가기 칩은 없앴다 — 화면이 짧아져 내리면 보인다. */}
      <nav aria-label="운영 바로가기" className="grid grid-cols-3 gap-8px">
        <Link onClick={() => track('settings_click', { what: 'go_roster' })} href={`/league/${orgSlug}/${leagueId}/players`} className="mm-press relative flex flex-col items-center justify-center gap-4px min-h-16 px-4px text-xs font-bold text-center border rounded-[var(--mm-radius-ctl)]" style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderColor: 'var(--mm-black)' }}>
          <Users size={18} aria-hidden />명단
        </Link>
        {clubFeatures.wallet && (
          <Link onClick={() => track('settings_click', { what: 'go_wallet' })} href={`/league/${orgSlug}/${leagueId}/wallet?tab=admin`} className="mm-press relative flex flex-col items-center justify-center gap-4px min-h-16 px-4px text-xs font-bold text-center border rounded-[var(--mm-radius-ctl)] border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)] text-[color:var(--mm-ink)]">
            <Wallet size={18} aria-hidden />월렛
            {chargeCount > 0 && (
              <span className="absolute top-1 right-1 inline-flex items-center justify-center min-w-5 h-5 px-1 text-xs font-black" style={{ background: 'var(--mm-live-bg)', color: '#FFFFFF', borderRadius: 999 }} aria-label={`충전 요청 ${chargeCount}건`}>{chargeCount}</span>
            )}
          </Link>
        )}
        {clubFeatures.draft && (
          <Link onClick={() => track('settings_click', { what: 'go_draft' })} href={`/league/${orgSlug}/${leagueId}/draft`} className="mm-press relative flex flex-col items-center justify-center gap-4px min-h-16 px-4px text-xs font-bold text-center border rounded-[var(--mm-radius-ctl)] border-[color:var(--mm-rule)] bg-[color:var(--mm-panel)] text-[color:var(--mm-ink)]">
            <Shuffle size={18} aria-hidden />드래프트
          </Link>
        )}
      </nav>

      {/* 회원 가입 · 계정 관리 */}
      <div id="settings-members" className="scroll-mt-24">
        <AccountApprovalPanel leagueId={leagueId} leagueHeaders={leagueHeaders} />
      </div>
      {/* 회원 가입률 — 명단 편집에서 옮겼다(2026-12-08 운영진, 미가입 명단 = 가입 독려용) */}
      <SignupRateCard leagueId={leagueId} leagueHeaders={leagueHeaders} isEditMode={isEditMode} />

      {/* 공개 범위 — 누르면 바로 저장. (리그 상태 칸은 2026-12-05 뺐다 — 읽는 곳이 없었다) */}
      <div id="settings-basic" className={CARD}>
        <div className="grid gap-8px grid-cols-[5.5rem_minmax(0,1fr)] sm:grid-cols-[8rem_minmax(0,1fr)] items-center">
          <div className="flex items-center gap-8px">
            {isPublic ? <Globe size={16} className="text-[color:var(--mm-muted)]" aria-hidden /> : <Lock size={16} className="text-[color:var(--mm-muted)]" aria-hidden />}
            <span className="text-sm font-bold text-[color:var(--mm-ink)]">공개 범위</span>
            <InfoTip text={isPublic
              ? '링크를 아는 사람은 로그인 없이 경기 기록·명단·순위를 볼 수 있어요.'
              : '로그인한 승인 회원만 볼 수 있어요. 링크가 있어도 로그인 전에는 아무것도 보이지 않아요.'} />
          </div>
          <div className="grid grid-cols-2 gap-8px">
            <button onClick={() => setVisibility(true)} disabled={savingVisibility || isPublic === null} className={segClass(isPublic === true)}>공개</button>
            <button onClick={() => setVisibility(false)} disabled={savingVisibility || isPublic === null} className={segClass(isPublic === false)}>
              {savingVisibility ? <Loader2 size={14} className="animate-spin inline" /> : '비공개'}
            </button>
          </div>
        </div>

      </div>

      {/* 운영 방식 — 2026-12-15 CEO 콘솔 「운영 설정」에서 옮김(동호회 어드민이 직접 정한다) */}
      <FoldCard id="settings-ops" what="ops" title="운영 방식"
        icon={<Shuffle size={16} className="text-[color:var(--mm-yellow-strong)] shrink-0" aria-hidden />}
        summary={['참가신청 요일·정원', '대진', '인스타그램']}>
        <ClubOpsForm leagueId={leagueId} headers={leagueHeaders} showWallet={clubFeatures.wallet} />
      </FoldCard>

      {/* 정기 일정 · 고정 대관 — 두 카드·두 저장 버튼이던 것을 하나로(2026-11-09 운영진).
          저장은 두 곳(schedule-settings · default-venue)에 차례로 보낸다.
          ⚠ 고정 대관은 일정 행에 복사해 넣지 않는다 — 복사하면 체육관이 바뀌었을 때 이미 만들어진
             예정 일정이 옛 장소에 굳는다. 특정 주만 다르면 경기 > 일정에서 그 날짜만 덮는다. */}
      <FoldCard id="settings-schedule" what="schedule" title="정기 일정 · 고정 대관"
        icon={<MapPin size={16} className="text-[color:var(--mm-yellow-strong)] shrink-0" aria-hidden />}
        summary={scheduleSummary}>
        <p className="text-xs text-[color:var(--mm-muted)] break-keep">
          매주 같은 시간·장소 · 다른 주는 일정 탭에서
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-16px">
          <div className="space-y-8px col-span-2 sm:col-span-4">
            <label htmlFor="set-place" className="t-label">장소</label>
            <Input id="set-place" value={defPlace} onChange={e => setDefPlace(e.target.value)} placeholder="예: 상암 체육관" className={FIELD} />
          </div>
          <div className="space-y-8px">
            <label htmlFor="set-time" className="t-label">시작 시간</label>
            <Input id="set-time" type="time" value={defTime} onChange={e => setDefTime(e.target.value)} className={FIELD} />
          </div>
          <div className="space-y-8px">
            <label htmlFor="set-capacity" className="t-label">정원</label>
            <Input id="set-capacity" type="number" min={1} inputMode="numeric" value={defCapacity} onChange={e => setDefCapacity(e.target.value)} placeholder="무제한" className={FIELD} />
          </div>
          <div className="space-y-8px">
            <label htmlFor="set-games" className="t-label">하루 경기 수</label>
            <Input id="set-games" type="number" min={1} max={10} value={gamesPerRound} onChange={e => setGamesPerRound(Number(e.target.value))} className={FIELD} />
          </div>
        </div>

        <Button onClick={saveScheduleAndVenue} disabled={saving === 'schedule'} className={`${SAVE_BTN} w-full`} size="sm">
          {saving === 'schedule' ? <Loader2 size={14} className="animate-spin mr-4px" /> : null}저장
        </Button>
      </FoldCard>

      {/* 영상 연동 — YouTube 채널 + 영상 제목의 팀 별칭을 한 카드로(2026-11-09).
          별칭: 업로더는 팀명을 줄여 쓴다(`챗지피지기` → `지피티`). 자동 매핑은 **여기 등록된 표기만**
          인정하고, 모르는 표기가 나오면 붙이지 않고 이유를 남긴다. 유사도로 추측해서 붙이면
          그럴듯하게 틀린 자리에 조용히 들어간다(2026-08-22 사고). */}
      <FoldCard id="settings-video" what="video" title="영상 연동"
        icon={<Youtube size={16} className="text-[color:var(--mm-live)] shrink-0" aria-hidden />}
        summary={[league.youtube_channel || '채널 없음', `팀 별칭 ${aliases.length}개`]}>

        <div className="space-y-8px">
          <div className="flex items-center gap-8px">
            <label htmlFor="set-yt" className="t-label">YouTube 채널</label>
            <InfoTip text="영상으로 일정을 맞출 때 이 채널의 영상을 읽어요. 제목 형식: 「260905 굿모닝vs빅현욱 1Q」(대진·쿼터) 또는 「260418 경기 9」(경기 번호)." />
          </div>
          <div className="flex gap-8px">
            <Input
              id="set-yt"
              placeholder="@채널핸들 (예: @우리팀농구단)"
              value={ytChannel}
              onChange={e => setYtChannel(e.target.value)}
              className={`${FIELD} flex-1`}
            />
            <Button
              onClick={() => save('youtube', { youtube_channel: ytChannel.trim() || null })}
              disabled={saving === 'youtube' || ytChannel.trim() === (league.youtube_channel ?? '')}
              className={`${SAVE_BTN} shrink-0`}
              size="sm"
            >
              {saving === 'youtube' ? <Loader2 size={14} className="animate-spin" /> : '저장'}
            </Button>
          </div>
        </div>

        <div className="space-y-8px pt-16px border-t border-[color:var(--mm-rule)]">
          <div className="flex items-center gap-8px">
            <span className="t-label">영상 제목의 팀 별칭</span>
            <InfoTip text="영상 제목에 팀명이 줄여 적힐 때 등록해요. 예: 제목의 「지피티」 = 팀 「챗지피지기」. 등록되지 않은 표기는 자동 연동이 붙이지 않고 건너뛰어요 — 틀린 경기에 붙는 것보다 나아서예요." />
          </div>
        <div className="flex gap-8px flex-wrap">
          {/* 팀 = 맞붙은 판(2026-12-08 운영진 「드롭다운 지양」) */}
          {aliasTeams.length === 0
            ? <span className="text-sm" style={{ color: 'var(--mm-muted)' }}>팀 없음</span>
            : <SegBoard ariaLabel="별칭을 붙일 팀" wrap size="sm" className="basis-full" cols="grid-cols-3 sm:grid-cols-4"
                value={aliasTeamId || null} onChange={setAliasTeamId}
                items={aliasTeams.map(t => ({ key: t.id, label: t.name }))} />}
          <label htmlFor="alias-text" className="sr-only">제목에 적히는 표기</label>
          <Input
            id="alias-text"
            placeholder="제목에 적히는 표기 (예: 지피티)"
            value={aliasText}
            onChange={e => setAliasText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !aliasSaving) { e.preventDefault(); addAlias() } }}
            className="bg-[color:var(--mm-panel)] border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] rounded-none flex-1 min-w-[160px] min-h-11"
          />
          <Button
            onClick={addAlias}
            disabled={aliasSaving || aliasText.trim().length === 0 || !aliasTeamId}
            className="mm-press bg-[color:var(--mm-yellow)] text-[color:var(--mm-black)] hover:brightness-95 hover:bg-[color:var(--mm-yellow)] cursor-pointer shrink-0 font-bold rounded-none min-h-11"
            size="sm"
          >
            {aliasSaving ? <Loader2 size={14} className="animate-spin" /> : '추가'}
          </Button>
        </div>

        {aliases.length === 0 ? (
          <p className="text-xs text-[color:var(--mm-muted)]">등록된 별칭이 없습니다.</p>
        ) : (
          <ul className="list-none p-0 m-0 divide-y divide-[color:var(--mm-rule)] border border-[color:var(--mm-rule)]">
            {aliases.map(a => (
              <li key={a.id} className="flex items-center gap-2 px-3 py-2 min-h-11">
                <span className="font-mono text-sm text-[color:var(--mm-ink)]">{a.alias}</span>
                <ChevronRight size={14} className="text-[color:var(--mm-muted)] shrink-0" aria-hidden />
                <span className="text-sm text-[color:var(--mm-ink-soft)] flex-1 min-w-0 truncate">{a.team_name}</span>
                <button
                  type="button"
                  onClick={() => removeAlias(a.id, a.alias)}
                  aria-label={`'${a.alias}' 별칭 삭제`}
                  className="shrink-0 px-3 min-h-11 whitespace-nowrap t-label hover:text-[color:var(--mm-ink)] cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)]"
                >
                  삭제
                </button>
              </li>
            ))}
          </ul>
        )}
        </div>
      </FoldCard>

      {/* 분기 — 팀 이름 + 날짜를 한 카드로(2026-11-09).
          분기별 팀 이름: 미라클은 분기마다 팀을 새로 짜고 이름도 바뀐다. 빈 칸은 에러가 아니라
          "기본 이름 사용"으로 조용히 떨어지므로(2026-09-17 3분기 사고) 여기서 눈에 보이게 둔다.
          날짜: 올해 1~4분기는 앱이 달력대로 알아서 만든다(2026-11-09 운영진) — 접어 둔다. */}
      {quarters.length > 0 && (
        <FoldCard id="settings-quarters" what="quarters" title="분기별 팀 이름"
          icon={<Calendar size={16} className="text-[color:var(--mm-muted)] shrink-0" aria-hidden />}
          summary={quarterSummary}>
          <p className="text-xs text-[color:var(--mm-muted)] break-keep">
            분기 자동 생성 · 팀 이름 바뀌면 그 분기에 입력
          </p>
          {aliasTeams.length > 0 && (
            <div className="space-y-8px">
              <span className="t-label">분기별 팀 이름</span>
          <div className="space-y-8px">
            {quarters.map(q => {
              const names = qTeamNames[q.id] ?? {}
              const isEditing = editingQTeams === q.id
              return (
                <div key={q.id} className="bg-[color:var(--mm-panel-alt)] border border-[color:var(--mm-rule)] px-16px pb-8px">
                  <div className="flex items-center justify-between gap-8px">
                    <span className={`font-bold text-sm tracking-tight tabular-nums ${q.is_current ? 'text-[color:var(--mm-yellow-strong)]' : 'text-[color:var(--mm-ink)]'}`}>
                      {String(q.year).slice(2)}.{q.quarter}Q {q.is_current ? '● 현재' : ''}
                    </span>
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQTeams(q.id)
                          setQTeamDraft(Object.fromEntries(aliasTeams.map(t => [t.id, names[t.id] ?? ''])))
                        }}
                        className="shrink-0 px-3 min-h-11 whitespace-nowrap t-label hover:text-[color:var(--mm-ink)] cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)]"
                      >편집</button>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="space-y-8px">
                      {aliasTeams.map(t => (
                        <div key={t.id} className="flex items-center gap-8px">
                          <label
                            htmlFor={`qteam-${q.id}-${t.id}`}
                            className="text-xs text-[color:var(--mm-muted)] w-24 shrink-0 truncate"
                          >{t.name}</label>
                          <ChevronRight size={14} className="text-[color:var(--mm-muted)] shrink-0" aria-hidden />
                          <Input
                            id={`qteam-${q.id}-${t.id}`}
                            value={qTeamDraft[t.id] ?? ''}
                            onChange={e => setQTeamDraft(prev => ({ ...prev, [t.id]: e.target.value }))}
                            placeholder={`${t.name} (기본 이름)`}
                            className="bg-[color:var(--mm-panel)] border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] text-sm rounded-none flex-1 min-w-0 min-h-11"
                          />
                        </div>
                      ))}
                      <div className="flex gap-8px pt-4px">
                        <Button
                          size="sm"
                          onClick={() => saveQuarterTeamNames(q.id)}
                          disabled={savingQTeams}
                          className="mm-press bg-[color:var(--mm-yellow)] text-[color:var(--mm-black)] hover:brightness-95 hover:bg-[color:var(--mm-yellow)] cursor-pointer text-xs font-bold rounded-none min-h-11"
                        >
                          {savingQTeams ? <Loader2 size={14} className="animate-spin" /> : '저장'}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingQTeams(null)}
                          disabled={savingQTeams}
                          className="border-[color:var(--mm-rule)] bg-transparent text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-panel)] hover:text-[color:var(--mm-ink)] cursor-pointer text-xs font-bold rounded-none min-h-11"
                        >취소</Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[color:var(--mm-ink-soft)] leading-relaxed">
                      {aliasTeams.map(t => names[t.id] ?? t.name).join(' · ')}
                      {aliasTeams.every(t => !names[t.id]) && (
                        <span className="text-[color:var(--mm-muted)]"> (전부 기본 이름)</span>
                      )}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
            </div>
          )}
          <details className="group">
            <summary className="min-h-11 inline-flex items-center text-sm font-bold underline underline-offset-2 cursor-pointer text-[color:var(--mm-ink-soft)]">
              분기 날짜 바꾸기 (특별한 경우만)
            </summary>
          <div className="space-y-8px mt-8px">
            {quarters.map(q => (
              <div key={q.id} className="bg-[color:var(--mm-panel-alt)] border border-[color:var(--mm-rule)] px-16px pb-8px">
                <div className="flex items-center justify-between">
                  <span className={`font-bold text-sm tracking-tight tabular-nums ${q.is_current ? 'text-[color:var(--mm-yellow-strong)]' : 'text-[color:var(--mm-ink)]'}`}>
                    {String(q.year).slice(2)}.{q.quarter}Q {q.is_current ? '● 현재' : ''}
                  </span>
                  {editingQuarter !== q.id && (
                    <button
                      onClick={() => {
                        setEditingQuarter(q.id)
                        setQStartDate(q.start_date ?? '')
                        setQEndDate(q.end_date ?? '')
                      }}
                      className="t-label min-h-11 whitespace-nowrap inline-flex items-center hover:text-[color:var(--mm-ink)] cursor-pointer"
                    >편집</button>
                  )}
                </div>
                {editingQuarter === q.id ? (
                  <div className="space-y-8px">
                    <div className="grid grid-cols-2 gap-8px">
                      <div>
                        <label className="t-label">시작일</label>
                        <Input type="date" value={qStartDate} onChange={e => setQStartDate(e.target.value)}
                          className="bg-[color:var(--mm-panel)] border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] text-xs mt-4px rounded-none" />
                      </div>
                      <div>
                        <label className="t-label">종료일</label>
                        <Input type="date" value={qEndDate} onChange={e => setQEndDate(e.target.value)}
                          className="bg-[color:var(--mm-panel)] border-[color:var(--mm-rule)] text-[color:var(--mm-ink)] text-xs mt-4px rounded-none" />
                      </div>
                    </div>
                    <div className="flex gap-8px">
                      <Button size="sm" onClick={() => saveQuarterDates(q.id)}
                        disabled={savingQuarter === q.id}
                        className="mm-press bg-[color:var(--mm-yellow)] text-[color:var(--mm-black)] hover:brightness-95 hover:bg-[color:var(--mm-yellow)] cursor-pointer text-xs font-bold rounded-none max-sm:min-h-11">
                        {savingQuarter === q.id ? <Loader2 size={14} className="animate-spin" /> : '저장'}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setEditingQuarter(null)}
                        className="border-[color:var(--mm-rule)] bg-transparent text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-panel)] hover:text-[color:var(--mm-ink)] cursor-pointer text-xs font-bold rounded-none max-sm:min-h-11">취소</Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[color:var(--mm-muted)]">
                    {q.start_date ? `${q.start_date} ~ ${q.end_date ?? '미지정'}` : '날짜 미설정 (달력 분기 자동 계산)'}
                  </p>
                )}
              </div>
            ))}
          </div>
          </details>
        </FoldCard>
      )}
    </div>
  )
}
