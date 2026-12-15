'use client'
import { track } from '@vercel/analytics'
import StatsGroupTabs from '@/components/league/StatsGroupTabs'
import { QuarterChips } from '@/components/league/QuarterChips'
import { useLeagueQuarter } from '@/contexts/LeagueQuarterContext'
import { useState, useEffect, useMemo, Suspense } from 'react'
import { useParams, useSearchParams, useRouter } from 'next/navigation'
import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import type { TeamInsights as TeamInsightsData } from '@/components/league/TeamInsightsSection'
import TeamsSkeleton from '@/components/league/teams/TeamsSkeleton'
import SectionCard from '@/components/league/ui/SectionCard'
import { type GridGame } from '@/components/league/TeamDailyRecordGrid'
import TeamBoard, { SeenMark } from '@/components/league/teams/TeamBoard'
import QuarterTrophies from '@/components/league/teams/QuarterTrophies'
import type { TeamForm } from '@/lib/stats/standings'
import type { PlayerStat } from '@/types/league'
import { useClub } from '@/contexts/ClubContext'
import { startedQuarters } from '@/lib/league/currentQuarter'


function LeagueTeamsPageInner() {
  const params = useParams<{ orgSlug: string; leagueId: string }>()
  const { orgSlug, leagueId } = params

  // 명단 편집(옛 /roster 운영자 화면) — URL ?edit=1 이 단일 진실이라 새로고침·/roster 리다이렉트가 그대로 이어진다.
  // 운영자가 아니면 ?edit=1 이 있어도 무시한다(토글도 안 보인다).
  const { openLogin } = useLeagueEditMode()
  const searchParams = useSearchParams()
  const router = useRouter()
  // 명단 편집은 2026-11-14 운영진 지시로 「명단」 탭(/players?edit=1)으로 옮겼다 — 옛 주소는 그리로 보낸다
  useEffect(() => {
    if (searchParams.get('edit') === '1') router.replace(`/league/${orgSlug}/${leagueId}/players?edit=1`)
  }, [searchParams, router, orgSlug, leagueId])
  // 동호회 기능 스위치(2026-12-15) — 팀 기록을 끈 동호회는 리더보드로(서버 데이터는 공개라 화면만 보냄)
  const teamStatsOn = useClub().features.team_stats
  useEffect(() => {
    if (!teamStatsOn) router.replace(`/league/${orgSlug}/${leagueId}/stats`)
  }, [teamStatsOn, router, orgSlug, leagueId])

  // 분기 선택은 리더보드·어워즈와 공유한다(페이지 이동 시 같은 분기 유지). 이름은 기존 참조를 살리려 그대로 둔다.
  // 분기 목록·기본 분기(지금 분기) 판정도 컨텍스트가 단일 출처다 — 여기서 /quarters 를 다시 부르지 않는다(2026-10-12).
  const {
    selectedQuarterId: selectedQId, setSelectedQuarterId: setSelectedQId,
    quarters, currentQuarter, ready: quarterCtxReady,
  } = useLeagueQuarter()

  // 팀 정체성 그룹 (team_id × 분기 팀명) — 전체 뷰에서 5팀 노출
  type TeamIdentity = {
    key: string
    team_id: string
    display_name: string
    color: string
    quarter_ids: string[]
    quarter_labels: string[]
    gp: number
    wins: number
    draws: number
    losses: number
    goals_for: number
    goals_against: number
    h2h: Record<string, { w: number; d: number; l: number }>
    // 특정 분기일 때만 온다(team-identities 4-1) — 최근 5경기 · 연승/연패 · 최근 경기일 · 승차
    form?: TeamForm | null
    games_behind?: number | null
    // withPlayers=1 — 이 정체성의 선수 기록(/stats?teamId=&quarterIds= 와 같은 캐시) · 정규 명단 · 리더
    players?: PlayerStat[]
    regular?: RegularPlayer[]
    leader_player_id?: string | null
    /** 선수 기록과 같은 경기 집합(기록 시작된 정규전)에서 이 팀이 뛴 경기 수 — 「경기당」 분모(2026-11-10) */
    stat_gp?: number
  }
  type RegularPlayer = { id: string; name: string; number: number | null; position: string | null; photo_url: string | null }
  type TeamsData = { identities: TeamIdentity[]; unassigned: PlayerStat[]; games: GridGame[]; locked: boolean; insights: TeamInsightsData | null }

  // 요청 정리(2026-10-26): 종전엔 /teams·/games·/stats·/leaders·/team-identities·정체성마다 /stats?teamId=·
  //   분기마다 /players·(전체면) 현재 분기 /stats 가 따로 나갔다(특정 분기 11회 · 「전체」 20회 안팎, 일부는 앞 응답을 기다림).
  //   지금은 team-identities?withPlayers=1 한 번이 같은 내용을 준다(+ 누적 맞대결 1회).
  const [data, setData] = useState<TeamsData | null>(null)
  const [status, setStatus] = useState<'loading' | 'ok' | 'login' | 'error'>('loading')
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  // 「전체」에서 비정규·게스트는 시즌 누적이 아니라 현재 분기 기준 — 비정규 참가자는 분기마다 바뀐다.
  // 「지금 분기」 정본(pickCurrentQuarter) — 컨텍스트가 고른다
  const currentQuarterId = currentQuarter?.id ?? null
  useEffect(() => {
    // 분기 목록이 오기 전엔 기본 분기가 아직 안 정해졌다 — 헛요청을 막는다
    if (!selectedQId || !quarterCtxReady) return
    let cancelled = false
    setStatus('loading')
    const qs = new URLSearchParams({ withPlayers: '1', withInsights: '1' })
    if (selectedQId !== 'all') qs.set('quarterId', selectedQId)
    else if (currentQuarterId) qs.set('unassignedQuarterId', currentQuarterId)
    fetch(`/api/leagues/${leagueId}/team-identities?${qs}`)
      .then(async r => {
        if (cancelled) return
        if (r.status === 401) { setStatus('login'); return }
        if (!r.ok) { setStatus('error'); return }
        const d = await r.json() as { identities?: TeamIdentity[]; unassigned_players?: PlayerStat[]; games?: GridGame[]; players_locked?: boolean; insights?: TeamInsightsData | null }
        if (cancelled) return
        setData({ identities: d.identities ?? [], unassigned: d.unassigned_players ?? [], games: d.games ?? [], locked: d.players_locked === true, insights: d.insights ?? null })
        setLoadedFor(selectedQId)
        setStatus('ok')
      })
      .catch(() => { if (!cancelled) setStatus('error') })
    return () => { cancelled = true }
  }, [leagueId, selectedQId, quarterCtxReady, currentQuarterId])

  const identities = useMemo(() => data?.identities ?? [], [data])
  const games = useMemo(() => data?.games ?? [], [data])
  // 분기 칩을 바꾼 직후 — 옛 분기 데이터를 새 분기 이름 아래 보이지 않게 아래 섹션을 자리로 바꾼다
  const dataLoading = status === 'loading' || loadedFor !== selectedQId

  // ── 데이터 가공 ───────────────────────────────────────────
  // 순위표: 정체성 API 데이터(팀명 override 반영, 전체 뷰에서 5팀 노출). identityKey 로 상대전적·탭을 고른다.
  const standings = useMemo(() => {
    return identities.map(id => ({
      identityKey: id.key,
      teamId: id.team_id,
      displayName: id.display_name,
      color: id.color,
      quarterLabels: id.quarter_labels,
      w: id.wins,
      d: id.draws,
      l: id.losses,
      gf: id.goals_for,
      ga: id.goals_against,
      form: id.form ?? null,
      gamesBehind: id.games_behind ?? null,
      leaderId: id.leader_player_id ?? null,
      statGp: id.stat_gp ?? null,
    }))
  }, [identities])

  // 팀 카드의 「상대 전적」 막대는 뺐다(2026-10-15) — 아래 「누적 맞대결」 섹션이 같은 대진 전적을 득실까지 보여 준다.

  // 팀별 선수 스탯: 이벤트 team_id 기준으로 나뉜 정체성별 기록 그대로
  // → 같은 선수가 여러 팀에서 뛰었으면 각 팀에 그 팀에서의 스탯만 표시됨
  // + 특정 분기면 정규 명단 선수가 스탯에 없을 때 0-fill 로 추가 (아직 안 뛴 분기 대응)
  const teamStats = useMemo(() => {
    const emptyStat = (r: RegularPlayer): PlayerStat => ({
      player_id: r.id,
      name: r.name,
      number: r.number,
      position: r.position,
      photo_url: r.photo_url,
      gp: 0,
      pts: 0, ppg: 0,
      reb: 0, rpg: 0,
      oreb: 0, orp: 0,
      dreb: 0, drp: 0,
      ast: 0, apg: 0,
      stl: 0, spg: 0,
      blk: 0, bpg: 0,
      tov: 0, topg: 0,
      pf: 0,
      fgm: 0, fga: 0, fg_pct: 0,
      fg2m: 0, fg2a: 0, fg2_pct: 0,
      fg3m: 0, fg3a: 0, fg3_pct: 0,
      ftm: 0, fta: 0, ft_pct: 0,
      efg_pct: 0,
      and_one: 0,
      ds_a: 0, ds_m: 0,
      lu_a: 0, lu_m: 0,
      md_a: 0, md_m: 0,
      team_reb_in_games: 0,
      team_poss_in_games: 0,
      minutes_played: 0,
      minutes_est: 0,
      minutes_est_used: false,
      pie_num: 0,
      pie_denom: 0,
    })
    const m: Record<string, PlayerStat[]> = {}
    for (const id of identities) {
      const statsArr = id.players ?? []
      const statPids = new Set(statsArr.map(p => p.player_id))
      const missing = selectedQId === 'all' ? [] : (id.regular ?? []).filter(r => !statPids.has(r.id))
      m[id.key] = [...statsArr, ...missing.map(emptyStat)]
    }
    return m
  }, [identities, selectedQId])

  // 팀 대시보드 「슛 유형」 재료 — team-identities 응답에 같이 온다(2026-11-30 캐시 읽기 2→1)
  const insights = dataLoading ? null : data?.insights ?? null


  // 비정규 섹션 — 어떤 팀 기록에도 들지 않은 선수(서버가 골라 준다).
  // 게스트 판정은 roster/page.tsx 와 같은 규칙(is_guest 또는 이름에 '게스트').
  const isGuest = (p: { name: string; is_guest?: boolean | null }) => Boolean(p.is_guest) || p.name.includes('게스트')
  // 순위판·레이더·라커룸 재료 — 순위 순서 그대로(standings)
  const boardTeams = useMemo(() => standings.map(st => ({
    key: st.identityKey, name: st.displayName, color: st.color,
    w: st.w, d: st.d, l: st.l, gf: st.gf, ga: st.ga, statGp: st.statGp,
    players: (teamStats[st.identityKey] ?? []).filter(p => !isGuest(p) && p.gp > 0),
    leaderId: st.leaderId,
  })), [standings, teamStats])
  // 슛 유형(팀 지표 대시보드) — team-insights 의 shot_types 를 팀 정체성별로
  const shotMix = useMemo(() => {
    if (!insights) return null
    const out: Record<string, { type: string; fga: number; fgm: number }[]> = {}
    for (const r of insights.shot_types) (out[r.team_key] ??= []).push({ type: r.type, fga: r.fga, fgm: r.fgm })
    return out
  }, [insights])
  const boardGames = useMemo(() => {
    const keyOf = (tid: string | null, qid: string | null | undefined) => {
      if (!tid) return null
      const id = identities.find(x => x.team_id === tid && (!qid || x.quarter_ids.includes(qid))) ?? identities.find(x => x.team_id === tid)
      return id?.key ?? null
    }
    return games
      .filter(g => g.is_complete !== false && !g.is_exhibition && g.home_score != null && g.away_score != null)
      .filter(g => g.date).map(g => ({ date: g.date!, slot: g.slot_num ?? 0, home: keyOf(g.home_team_id, g.quarter_id), away: keyOf(g.away_team_id, g.quarter_id), hs: g.home_score!, as: g.away_score! }))
  }, [games, identities])

  const base = `/league/${orgSlug}/${leagueId}`

  // 첫 진입 — 분기 목록·팀 데이터가 오기 전에는 화면 모양 자리만 깐다
  if (!quarterCtxReady || (status === 'loading' && !data)) return <div className="mm-brand"><TeamsSkeleton /></div>

  // 분기가 하나도 없으면 순위를 그릴 수 없다. 분기 추가는 명단 편집의 「분기 관리」에서 한다(옛 /roster 링크 대체).
  if (quarters.length === 0) return (
    <div className="mm-brand space-y-4">
      <SectionCard variant="standalone">
        <div className="text-center py-12">
          <p className="text-sm" style={{ color: 'var(--mm-muted)' }}>아직 분기가 없어요</p>
        </div>
      </SectionCard>
    </div>
  )

  return (
    <div className="mm-brand space-y-3 lg:space-y-4">
      {/* 스탯 우산 서브탭 — 리더보드 · 팀 (2026-09-28 4→2, 어워즈·명단 흡수) */}
      <StatsGroupTabs base={base} active="teams" />
      {/* ── 분기 버튼 탭 ── */}
      <SectionCard variant="standalone">
        <h2 className="mm-page-title mb-3">팀</h2>
        <QuarterChips
          quarters={startedQuarters(quarters, selectedQId).map(q => ({ id: q.id, label: `${String(q.year).slice(2)}.${q.quarter}Q`, isCurrent: q.is_current }))}
          value={selectedQId}
          onChange={id => { setSelectedQId(id); track('teams_click', { what: 'quarter' }) }}
        />
      </SectionCard>

      {status === 'login' ? (
        // 401 — 선수 기록은 승인 회원만(리그 비공개 유지). 빈 화면 대신 한 줄 안내
        <SectionCard variant="standalone">
          <div className="text-center py-10 space-y-3">
            <p className="text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>팀 기록은 로그인 회원 전용</p>
            <button type="button" onClick={openLogin}
              className="mm-press inline-flex items-center justify-center min-h-11 px-4 text-sm font-bold cursor-pointer"
              style={{ background: 'var(--mm-ink)', color: 'var(--mm-panel)', borderRadius: 'var(--mm-radius-ctl)' }}>
              로그인
            </button>
          </div>
        </SectionCard>
      ) : status === 'error' ? (
        <SectionCard variant="standalone">
          <p className="text-sm text-center py-10" style={{ color: 'var(--mm-muted)' }}>팀 기록 불러오기 실패. 잠시 뒤 재시도.</p>
        </SectionCard>
      ) : dataLoading ? (
        <TeamsSkeleton />
      ) : (
        <>
        {/* ── 팀 탭 세 층(2026-11-12 운영진 개편) — 순위판 · 레이더 · 라커룸. 숫자는 teams/_lib/teamBoard.ts ── */}
        <TeamBoard
          teams={boardTeams}
          games={boardGames}
          shots={shotMix}
        />

        {/* 선수 표·비정규 선수 칸은 2026-12-04 운영진 결정으로 뺐다 — 리더보드에서 팀 칩을 누른 것과 같은 표였다.
            팀 탭은 「팀 이야기」만, 선수 기록은 리더보드(팀 필터를 건 채)로 보낸다. */}
        {!data?.locked && standings.length > 0 && (
          <SectionCard variant="standalone" ariaLabel="팀 선수 기록">
            <p className="text-base font-black break-keep" style={{ color: 'var(--mm-ink)' }}>팀 선수 기록</p>
            <p className="mt-0.5 text-xs font-bold break-keep" style={{ color: 'var(--mm-muted)' }}>리더보드에서 그 팀 선수만 보여요</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {standings.map(o => (
                <Link key={o.identityKey} href={`${base}/stats?team=${encodeURIComponent(o.displayName)}`}
                  onClick={() => track('teams_click', { what: 'team_records' })}
                  className="mm-press min-h-11 px-3 inline-flex items-center gap-2 text-sm font-bold"
                  style={{ border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)', color: 'var(--mm-ink)', background: 'var(--mm-panel-alt)' }}>
                  <span className="min-w-0 flex-1 whitespace-nowrap">{o.displayName}</span>
                  <ChevronRight size={16} aria-hidden className="shrink-0" style={{ color: 'var(--mm-muted)' }} />
                </Link>
              ))}
            </div>
          </SectionCard>
        )}
        {/* 분기 우승 트로피 — 팀 성적·지표 아래로(2026-12-04) */}
        <SeenMark what="trophies"><QuarterTrophies leagueId={leagueId} /></SeenMark>
        </>
      )}
    </div>
  )
}

// useSearchParams 는 Suspense 경계 내에서 호출해야 하므로 default export 에서 감싼다(stats 페이지와 같은 패턴).
export default function LeagueTeamsPage() {
  return (
    <Suspense fallback={<div className="mm-brand"><TeamsSkeleton /></div>}>
      <LeagueTeamsPageInner />
    </Suspense>
  )
}
