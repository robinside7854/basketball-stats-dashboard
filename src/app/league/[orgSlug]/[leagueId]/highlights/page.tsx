// 하이라이트 피드 — 탭 4개(경기별 · 명경기 · 커리어 마일스톤 · 베스트샷)와 선수별 화면을 한 피드로 (리뉴얼 4단계, 2026-10-12).
//
// 상태는 전부 URL 쿼리 — 링크 공유·뒤로가기가 그대로 된다. 칩 규칙은 HighlightsFeedChips 주석.
//   (없음)               날짜 카드 피드 — 누르면 ?date=
//   ?date=D[&player=P]   그날 클립 (재생기 고정 + 목록)            ← 옛 /highlights/[date]
//   ?player=P            그 선수 클립 (핀 지정 포함)               ← 옛 /highlights/player/[id]
//   ?f=best[&player=P]   베스트샷(핀) 클립                         ← 옛 /highlights/best-shots
//   ?f=classics          명경기                                     ← 옛 /highlights/classics
//   ?f=milestones        커리어 마일스톤                            ← 옛 /highlights/milestones
// 옛 주소는 각 page.tsx 가 이 피드로 redirect 한다(쿼리 보존 — 짧은 링크 /h/ 도 옛 주소를 가리킨다).
//
// 접근 — 옛 페이지들과 똑같이 둔다.
//   · 비공개 리그 미승인: raw HTML 누출 방지로 데이터 조회 전에 null (layout 이 게이트 화면을 그린다)
//   · 베스트샷: 공개 리그면 누구나(옛 best-shots 는 isLeaguePrivateGated 만 봤다)
//   · 그 밖의 전부: 승인 회원 전용(getApprovedSession) — 날짜 목록도 비회원에게는 싣지 않는다
// 캐시 — 옛 페이지들의 unstable_cache 키·태그를 그대로 쓴다. 개인 데이터(핀 상태·세션)는 캐시 밖.
// 「내 클립」 카드(2026-10-26) — 세션의 선수 id 로 기존 선수 피드 캐시(getPlayerCached, 키 = 선수)를 읽어
//   여기서 센다. 캐시 항목 자체는 「그 선수의 클립」이라 누가 보든 같고(승인 회원이면 누구 클립이든 볼 수 있다),
//   「누가 보고 있나」는 캐시에 들어가지 않는다.
import Link from 'next/link'
import { unstable_cache } from 'next/cache'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Film, PlayCircle, ChevronRight, Clock, VideoOff, Pin, Trophy, UserX } from 'lucide-react'
import { createClient } from '@/lib/supabase/admin'
import { Avatar } from '@/components/league/ui'
import PlayerName from '@/components/league/ui/PlayerName'
import InfoTip from '@/components/league/ui/InfoTip'
import { EmptyState } from '@/components/league/ui'
import HighlightsBrowser from '@/components/highlights/HighlightsBrowser'
import PlayerHighlightsBrowser from '@/components/highlights/PlayerHighlightsBrowser'
import HighlightsFeedChips, { type FeedKind, type FeedPlayerLabel } from '@/components/league/highlights/HighlightsFeedChips'
import { formatFeedDate } from '@/components/league/highlights/feedFormat'
import FeedKeyed from '@/components/league/highlights/FeedKeyed'
import WeekReel from '@/components/league/highlights/WeekReel'
import ShortformFeed from '@/components/league/highlights/ShortformFeed'
import { pickReel } from '@/lib/highlights/reel'
import MyClipsCard, { MarkMyClipsSeen } from '@/components/league/highlights/MyClipsCard'
import ClassicGameCard from '@/components/league/highlights/ClassicGameCard'
import { loadRecentRounds, loadRoundDetail, loadPlayerHighlights, loadLeagueBestShots } from '@/lib/highlights/loader'
import { loadIdentityResolver } from '@/lib/stats/teamIdentity'
import { tallyDayRecord, type DayRecord, type DayRecordGame } from '@/lib/stats/dayRecord'
import { computeClassicGames } from '@/lib/stats/classicGames'
import StatGate from '@/components/league/auth/StatGate'
import { getApprovedSession, isLeaguePrivateGated } from '@/lib/auth/guard'
import { resolveTeamId } from '@/lib/league/teamScope'

// ── 날짜 카드 W-L 뱃지 ──────────────────────────────────────────
// 규칙은 lib/stats/dayRecord.ts 한 벌 — 홈·일정·박스스코어와 같다(2026-10-15):
//   친선전 제외(친선전뿐인 날은 친선전으로 세고 「친선」 표시) · 정체성 키로 묶음 · 승률 → 득실.
//   (종전엔 친선 포함 · 승 순이라 같은 날 홈과 승패가 달랐다.) 날짜 카드 자체는 친선 날도 그대로 남는다.
async function computeRoundRecords(
  supabase: SupabaseClient,
  leagueId: string,
  dates: string[],
): Promise<Record<string, DayRecord>> {
  if (dates.length === 0) return {}
  const [{ data: games }, resolver] = await Promise.all([
    supabase
      .from('league_games')
      .select('date, home_team_id, away_team_id, home_score, away_score, quarter_id, is_exhibition')
      .eq('league_id', leagueId)
      .eq('is_complete', true)
      .in('date', dates),
    loadIdentityResolver(supabase, leagueId),
  ])
  const byDate: Record<string, DayRecordGame[]> = {}
  const side = (teamId: string | null, quarterId: string | null) => {
    const id = resolver(teamId, quarterId)
    return id ? { key: id.key, name: id.display_name, color: id.color } : null
  }
  for (const g of (games ?? []) as Array<{
    date: string
    home_team_id: string | null
    away_team_id: string | null
    home_score: number | null
    away_score: number | null
    quarter_id: string | null
    is_exhibition: boolean | null
  }>) {
    (byDate[g.date] ??= []).push({
      home: side(g.home_team_id, g.quarter_id),
      away: side(g.away_team_id, g.quarter_id),
      home_score: g.home_score,
      away_score: g.away_score,
      is_exhibition: g.is_exhibition,
    })
  }
  return Object.fromEntries(Object.entries(byDate).map(([date, gs]) => [date, tallyDayRecord(gs)]))
}

// ── 캐시 (옛 페이지들과 같은 키·태그) ──────────────────────────────
const getLandingCached = (leagueId: string) =>
  unstable_cache(
    async () => {
      const sb = createClient()
      // 시즌 전체 날짜 (한 시즌 최대 ~50 · 여유롭게 60)
      const rounds = await loadRecentRounds(sb, leagueId, 60)
      const records = await computeRoundRecords(sb, leagueId, rounds.map(r => r.date))
      return { rounds, records }
    },
    // v4: 카드 썸네일(thumb_video_id) 추가 · v5: 승패 = dayRecord(친선 제외)
    ['highlights-landing-v5', leagueId],
    { tags: [`league-${leagueId}`, `league-${leagueId}-games`, `league-${leagueId}-events`], revalidate: 3600 },
  )

const getRoundCached = (leagueId: string, date: string) =>
  unstable_cache(
    async () => loadRoundDetail(createClient(), leagueId, date),
    ['highlights-round-detail-v2', leagueId, date],
    { tags: [`league-${leagueId}`, `league-${leagueId}-games`, `league-${leagueId}-events`], revalidate: 3600 },
  )

const getPlayerCached = (leagueId: string, playerId: string) =>
  unstable_cache(
    async () => loadPlayerHighlights(createClient(), leagueId, playerId),
    ['highlights-player-page-v2', leagueId, playerId],
    { tags: [`league-${leagueId}`, `league-${leagueId}-events`, `league-${leagueId}-players-${playerId}`], revalidate: 3600 },
  )

const getBestCached = (leagueId: string) =>
  unstable_cache(
    async () => {
      const sb = createClient()
      const detail = await loadLeagueBestShots(sb, leagueId)
      const pids = detail.players.map(p => p.id)
      let photoMap: Record<string, string | null> = {}
      if (pids.length > 0) {
        const { data } = await sb.from('league_players').select('id, photo_url').in('id', pids)
        photoMap = Object.fromEntries(((data ?? []) as Array<{ id: string; photo_url: string | null }>).map(r => [r.id, r.photo_url]))
      }
      return { ...detail, photoMap }
    },
    ['highlights-best-shots-v2', leagueId],
    { tags: [`league-${leagueId}`, `league-${leagueId}-events`, `league-${leagueId}-pins`], revalidate: 3600 },
  )

const getClassicsCached = (leagueId: string) =>
  unstable_cache(
    async () => computeClassicGames(null, leagueId),
    ['league-classics-page', leagueId],
    { tags: [`league-${leagueId}`, `league-${leagueId}-games`], revalidate: 300 },
  )

// ── 화면 하나 = 캐시 읽기 1회 (2026-11-30 성능 점검) ─────────────────────────
//   종전엔 첫 화면이 날짜 목록 · 내 클립 · 바로 재생(브라우저에서 따로) = 3회, 날짜·선수·베스트샷·명경기 화면이 2~3회였다.
//   위 캐시들을 이 묶음 하나로 감싼다 — 안쪽 캐시는 묶음이 비었을 때만 읽힌다. 키 = 화면 종류 + 날짜 + 선수 + (첫 화면만) 나.
//   「나」 id 가 키에 들어가지만 내용은 그 선수의 공개 하이라이트(회원이면 누구나 보는 것)라 개인 정보가 아니다.
type HighlightsView = { kind: FeedKind; date: string | null; playerId: string | null; meId: string | null }
const getViewCached = (leagueId: string, v: HighlightsView) =>
  unstable_cache(
    async () => {
      const home = v.kind === 'all' && !v.date && !v.playerId
      const [landing, playerData, roundDetail, best, classics, mineData] = await Promise.all([
        getLandingCached(leagueId)(),
        v.kind === 'all' && v.playerId ? getPlayerCached(leagueId, v.playerId)() : Promise.resolve(null),
        v.kind === 'all' && v.date ? getRoundCached(leagueId, v.date)() : Promise.resolve(null),
        v.kind === 'best' ? getBestCached(leagueId)() : Promise.resolve(null),
        v.kind === 'classics' ? getClassicsCached(leagueId)() : Promise.resolve(null),
        home && v.meId ? getPlayerCached(leagueId, v.meId)().catch(() => null) : Promise.resolve(null),
      ])
      const latest = home ? landing.rounds.find(r => r.status === 'ready') ?? null : null
      const reel = latest ? pickReel((await getRoundCached(leagueId, latest.date)()).clips) : null
      return { landing, playerData, roundDetail, best, classics, mine: summarizeMyClips(mineData), reel }
    },
    ['highlights-view-v1', leagueId, v.kind, v.date ?? '', v.playerId ?? '', v.meId ?? ''],
    {
      tags: [
        `league-${leagueId}`, `league-${leagueId}-games`, `league-${leagueId}-events`, `league-${leagueId}-pins`,
        ...(v.playerId ? [`league-${leagueId}-players-${v.playerId}`] : []),
        ...(v.meId ? [`league-${leagueId}-players-${v.meId}`] : []),
      ],
      // 명경기 안쪽 캐시가 5분이라 묶음도 그 화면만 5분(나머지는 1시간 — 무효화는 태그로 즉시)
      revalidate: v.kind === 'classics' ? 300 : 3600,
    },
  )()

// 선수 칩 이름 — 팀 소유 명단에서(league_id 로 찾으면 대회 묶음에서 0명). 캐시 밖, 한 행.
async function loadPlayerLabel(leagueId: string, playerId: string): Promise<FeedPlayerLabel | null> {
  const sb = createClient()
  const teamId = await resolveTeamId(leagueId)
  const { data } = await sb
    .from('league_players')
    .select('id, name, number, photo_url')
    .eq('id', playerId)
    .eq('team_id', teamId)
    .maybeSingle()
  const r = data as { id: string; name: string; number: number | string | null; photo_url: string | null } | null
  if (!r) return null
  const n = r.number == null || r.number === '' ? null : Number(r.number)
  return { id: r.id, name: r.name, number: Number.isFinite(n) ? n : null, photo_url: r.photo_url }
}

function one(v: string | string[] | undefined): string | null {
  const s = Array.isArray(v) ? v[0] : v
  return s && s.length <= 64 ? s : null
}

const GATE_COPY: Record<Exclude<FeedKind, 'best'>, { title: string; description: string }> = {
  shortform:  { title: '하이라이트는 회원 전용', description: '클러치샷·경기 클립은 회원 전용.' },
  all:        { title: '하이라이트는 회원 전용', description: '클러치샷·경기 클립은 회원 전용.' },
  classics:   { title: '명경기는 회원 전용',     description: '월별 명경기·선정 이유는 회원 전용.' },
}

export default async function HighlightsFeedPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; leagueId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { orgSlug, leagueId } = await params
  const sp = await searchParams

  // 비공개 리그 raw HTML 누출 방지 — layout 만 막으면 page 가 병렬 렌더돼 RSC 청크로 샌다.
  if (await isLeaguePrivateGated(leagueId)) return null

  const fRaw = one(sp.f)
  const kind: FeedKind = fRaw === 'best' || fRaw === 'classics' || fRaw === 'shortform' ? fRaw : 'all'
  const dateRaw = one(sp.date)
  const date = kind === 'all' && dateRaw && /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : null
  const playerRaw = one(sp.player)
  const playerId = kind === 'all' || kind === 'best' ? playerRaw : null

  const base = `/league/${orgSlug}/${leagueId}`
  const hl = `${base}/highlights`
  const session = await getApprovedSession(leagueId)
  const approved = !!session
  const meId = session?.pid ?? null

  // 날짜 시트 — 클립이 있는 날만. 비회원에게는 날짜 목록도 싣지 않는다(옛 랜딩과 같은 문).
  // 비회원은 베스트샷만 본다 — 그 밖의 화면은 아무것도 읽지 않는다(아래 StatGate)
  const view = approved || kind === 'best'
    // 숏폼 모음은 본문을 브라우저가 따로 읽는다(운영진 확인이 필요해 캐시에 못 싣는다) — 날짜 목록만 쓰므로 첫 화면 묶음을 같이 쓴다
    ? await getViewCached(leagueId, kind === 'shortform'
        ? { kind: 'all', date: null, playerId: null, meId }
        : { kind, date, playerId, meId: kind === 'all' && !date && !playerId ? meId : null })
    : null
  const landing = approved ? view?.landing ?? null : null
  const days = (landing?.rounds ?? []).filter(r => r.status === 'ready').map(r => ({ date: r.date, clips: r.clips_count }))

  // 선수 모드는 로더가 이름을 주므로 따로 묻지 않는다
  // 날짜·선수 고르기가 서로를 거른다(2026-11-10 운영진) — 날짜를 골랐으면 그날 장면이 있는 선수만,
  //   선수를 골랐으면 그 선수 장면이 있는 날만. 재료는 본문이 어차피 읽는 캐시 그대로(한 번씩만 읽는다).
  const playerData = approved ? view?.playerData ?? null : null
  const roundDetail = approved ? view?.roundDetail ?? null : null
  const datePlayerIds = roundDetail ? roundDetail.players.map(p => p.id) : null
  const playerDates = playerData ? [...new Set(playerData.clips.map(c => c.game_date).filter((d): d is string => !!d))] : null
  const knownPlayer: FeedPlayerLabel | null = playerData
    ? { id: playerData.player.id, name: playerData.player.name, number: playerData.player.number, photo_url: playerData.player.photo_url }
    : playerId ? await loadPlayerLabel(leagueId, playerId) : null

  const header = (
    <div className="space-y-3 lg:space-y-4">
      {/* 기록실 서브탭은 2026-11-04 「기록」 탭으로 옮겼다(운영진) */}
      <div className="flex items-center gap-3">
        <Film size={24} style={{ color: 'var(--mm-yellow-strong)' }} aria-hidden />
        <h1 className="mm-page-title">
          하이라이트
        </h1>
      </div>
      <HighlightsFeedChips leagueId={leagueId} days={days} knownPlayer={knownPlayer} datePlayerIds={datePlayerIds} playerDates={playerDates} />
    </div>
  )

  if (kind !== 'best' && !approved) {
    return (
      <div className="space-y-4 mm-brand">
        {header}
        <StatGate fullPage {...GATE_COPY[kind]} />
      </div>
    )
  }

  let body: React.ReactNode

  if (kind === 'best') {
    const detail = view?.best ?? await getBestCached(leagueId)()
    const pinner = playerId ? detail.players.find(p => p.id === playerId) ?? null : null
    if (detail.clips.length === 0) {
      body = (
        <EmptyState
          icon={Pin}
          title="아직 핀한 베스트샷이 없어요"
          description="재생기 아래 농구공 버튼으로 핀한 샷이 모이는 곳."
        />
      )
    } else if (playerId && !pinner) {
      body = (
        <EmptyState
          icon={Pin}
          title={`${knownPlayer?.name ?? '이 선수'}의 베스트샷이 아직 없어요`}
          description="농구공 버튼으로 핀한 샷이 모이는 곳."
          action={<FeedLinks links={[
            { href: `${hl}?player=${encodeURIComponent(playerId)}`, label: '이 선수 클립 보기' },
            { href: `${hl}?f=best`, label: '모든 베스트샷' },
          ]} />}
        />
      )
    } else {
      body = (
        <>
          <ModeLine
            title={pinner ? <><PlayerName id={pinner.id} name={pinner.name} hitArea={false} /> · 베스트샷</> : '베스트샷'}
            sub={pinner ? `직접 핀한 시그니처 샷 ${pinner.count}개` : `선수들이 직접 핀한 시그니처 샷 · ${detail.players.length}명 · ${detail.clips.length}개 클립`}
            avatar={pinner ? { src: detail.photoMap[pinner.id] ?? null, name: pinner.name } : null}
          />
          <FeedKeyed>
            <HighlightsBrowser detail={detail} feed={{ preserveParams: ['f'] }} />
          </FeedKeyed>
        </>
      )
    }
  } else if (kind === 'shortform') {
    body = <FeedKeyed><ShortformFeed leagueId={leagueId} /></FeedKeyed>
  } else if (kind === 'classics') {
    const games = view?.classics ?? await getClassicsCached(leagueId)()
    body = (
      <>
        {/* 뽑는 기준은 ⓘ 안으로(리뉴얼 R4, 2026-10-31 — 종전엔 화면에 문단으로 적었다).
            왜 이 경기가 뽑혔는지 설명할 수 있어야 목록을 믿는다 — 기준 자체는 그대로 남긴다. */}
        <ModeLine
          title={<span className="inline-flex items-center gap-1">명경기<InfoTip label="명경기 뽑는 방법" text="위닝샷 · 역전 3회 이상 · 2점 차 이내 · 총 38점 이상 — 이 넷 중 3개 이상을 채운 경기를 그 달의 명경기로 골라요. 3개를 채운 경기가 없는 달은 2개로 낮춰요. 같은 조건이면 위닝샷 → 역전 → 점수차 → 총득점 순으로 앞서요." /></span>}
          sub={`월별 1경기 · ${games.length}개월`}
        />
        {games.length === 0 ? (
          <EmptyState icon={Trophy} title="아직 명경기가 없어요" description="경기가 쌓이면 달마다 한 경기 자동 선정." />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {games.map(g => <ClassicGameCard key={g.gameId} g={g} leagueId={leagueId} />)}
          </div>
        )}
      </>
    )
  } else if (date) {
    const detail = roundDetail ?? await getRoundCached(leagueId, date)()
    const playerMissing = !!playerId && !detail.clips.some(c => c.player_id === playerId)
    body = (
      <>
        <ModeLine
          title={formatFeedDate(date, true)}
          sub={`${detail.clips.length}개 클립 · ${detail.players.length}명 선수 · ${detail.teams.length}팀`}
        />
        {detail.clips.length === 0 ? (
          <EmptyState icon={Film} title="이 날에는 하이라이트가 없어요" description="영상 시각이 기록된 득점 장면만 표시." />
        ) : playerMissing ? (
          <EmptyState
            icon={UserX}
            title={`이 날 ${knownPlayer?.name ?? '이 선수'}의 클립이 없어요`}
            action={<FeedLinks links={[
              { href: `${hl}?date=${date}`, label: '이 날 전체 클립' },
              { href: `${hl}?player=${encodeURIComponent(playerId!)}`, label: '이 선수 전체 클립' },
            ]} />}
          />
        ) : (
          <FeedKeyed>
            <HighlightsBrowser detail={detail} feed={{ preserveParams: ['date'] }} />
          </FeedKeyed>
        )}
      </>
    )
  } else if (playerId) {
    if (!playerData) {
      body = <EmptyState icon={UserX} title="선수를 찾을 수 없어요" description="잘못된 링크 · 위 「선수」에서 선택" />
    } else {
      // 핀 상태 · 편집 UI 초기값 (개인 상태라 캐시 밖). team_id 로 소속 확인 — 명단은 팀 소유.
      const sb = createClient()
      const teamId = await resolveTeamId(leagueId)
      const { data: pinRow } = await sb
        .from('league_players')
        .select('pinned_event_ids')
        .eq('id', playerId)
        .eq('team_id', teamId)
        .maybeSingle()
      const pinnedEventIds = (pinRow as { pinned_event_ids: string[] | null } | null)?.pinned_event_ids ?? []
      const p = playerData.player
      body = (
        <>
          <ModeLine
            title={<>{p.number != null ? `#${p.number} ` : ''}<PlayerName id={p.id} name={p.name} hitArea={false} /></>}
            sub={[
              `총 ${playerData.clips.length}개 클립`,
              playerData.quarters.length > 0 ? `${playerData.quarters.length}분기` : null,
              playerData.shotTypes.length > 0 ? `${playerData.shotTypes.length}유형` : null,
            ].filter(Boolean).join(' · ')}
            avatar={{ src: p.photo_url, name: p.name }}
          />
          {playerData.clips.length === 0 ? (
            <EmptyState icon={Film} title="이 선수의 하이라이트가 없어요" description="영상 시각이 기록된 득점 장면만 표시." />
          ) : (
            <FeedKeyed>
              {playerId === meId && (() => {
                const m = summarizeMyClips(playerData)
                return m ? <MarkMyClipsSeen leagueId={leagueId} date={m.date} /> : null
              })()}
              <PlayerHighlightsBrowser
                player={p}
                clips={playerData.clips}
                quarters={playerData.quarters}
                shotTypes={playerData.shotTypes}
                orgSlug={orgSlug}
                leagueId={leagueId}
                initialPinnedEventIds={pinnedEventIds}
                feed={{ preserveParams: ['player'] }}
              />
            </FeedKeyed>
          )}
        </>
      )
    }
  } else {
    // 날짜 카드 격자 첫 칸 — 내 클립이 있는 가장 최근 경기일과 그날 클립 수 (선수 피드와 같은 클립 정의)
    const mine = view?.mine ?? null
    const lead = mine ? (
      <MyClipsCard
        leagueId={leagueId}
        href={`${hl}?player=${encodeURIComponent(meId!)}`}
        date={mine.date}
        count={mine.count}
        thumbVideoId={mine.thumbVideoId}
        wide
      />
    ) : null
    // 맨 위 「지난 경기 하이라이트」 — 누르면 바로 전체화면 연속 재생(2026-11-10 운영진)
    const latest = (landing?.rounds ?? []).find(r => r.status === 'ready') ?? null
    body = (
      <>
        {lead}
        {latest && <WeekReel leagueId={leagueId} date={latest.date} href={`${hl}?date=${latest.date}`} thumbVideoId={latest.thumb_video_id ?? null} initialReel={view?.reel ?? null} />}
        <DayCards hl={hl} rounds={landing?.rounds ?? []} records={landing?.records ?? {}} />
      </>
    )
  }

  return (
    <div className="space-y-4 mm-brand">
      {header}
      {body}
    </div>
  )
}

// ── 조각들 ─────────────────────────────────────────────────────────

/** 선수 피드에서 「가장 최근 경기일 · 그날 클립 수 · 썸네일 영상」 — 클립이 없으면 null */
function summarizeMyClips(
  data: { clips: Array<{ game_date?: string; video_id: string; shot_type?: string }> } | null,
): { date: string; count: number; thumbVideoId: string | null } | null {
  if (!data) return null
  let date: string | null = null
  for (const c of data.clips) if (c.game_date && (!date || c.game_date > date)) date = c.game_date
  if (!date) return null
  const day = data.clips.filter(c => c.game_date === date && c.shot_type !== 'steal')   // 스틸은 「수비」 필터 전용(2026-11-24)
  return { date, count: day.length, thumbVideoId: day.find(c => c.video_id)?.video_id ?? null }
}

function ModeLine({ title, sub, avatar }: { title: React.ReactNode; sub?: string; avatar?: { src: string | null; name: string } | null }) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      {avatar && <Avatar src={avatar.src} name={avatar.name} size={40} decorative />}
      <div className="min-w-0">
        <h2 className="font-black text-lg lg:text-xl break-keep leading-snug" style={{ color: 'var(--mm-ink)' }}>{title}</h2>
        {sub && <p className="text-xs font-semibold mt-0.5" style={{ color: 'var(--mm-muted)' }}>{sub}</p>}
      </div>
    </div>
  )
}

function FeedLinks({ links }: { links: Array<{ href: string; label: string }> }) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {links.map(l => (
        <Link
          key={l.href}
          href={l.href}
          className="mm-press inline-flex items-center gap-1 min-h-11 px-4 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
          style={{ background: 'var(--mm-panel)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}
        >
          {l.label} <ChevronRight size={14} aria-hidden />
        </Link>
      ))}
    </div>
  )
}

type LandingRound = Awaited<ReturnType<ReturnType<typeof getLandingCached>>>['rounds'][number]

function DayCards({ hl, rounds, records, lead }: { hl: string; rounds: LandingRound[]; records: Record<string, DayRecord>; lead?: React.ReactNode }) {
  if (rounds.length === 0 && !lead) {
    return (
      <EmptyState
        icon={Film}
        title="아직 경기한 날이 없어요"
        description="경기가 열리면 날짜가 보여요"
      />
    )
  }
  return (
    <>
      <div className="grid gap-2 sm:gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {lead}
        {rounds.map(r => {
          const isReady = r.status === 'ready'
          const isPendingRecord = r.status === 'pending_record'
          const teamRecords = records[r.date]?.teams ?? []
          const exhibitionOnly = records[r.date]?.exhibitionOnly ?? false
          const StatusIcon = isReady ? PlayCircle : isPendingRecord ? Clock : VideoOff
          const statusLabel = isReady ? null : isPendingRecord ? '기록 대기 중' : '영상 없음'
          const statusHint = isReady ? null : isPendingRecord
            ? '영상은 있지만 아직 장면 기록이 없어요'
            : '아직 영상이 올라오지 않았어요'
          const cardStyle: React.CSSProperties = {
            background: 'var(--mm-panel)',
            border: '1px solid var(--mm-rule)',
            borderRadius: 'var(--mm-radius-card)',
          }

          const inner = (
            <>
              {/* 썸네일 — 그날 첫 경기 대표 영상. 없으면 상태 아이콘.
                  폰은 왼쪽 작은 칸 + 오른쪽 글(2026-11-04) — 위에 큰 썸네일을 두면 한 화면에 카드가 1~2장뿐이었다 */}
              <div className="relative aspect-video overflow-hidden w-28 shrink-0 self-start m-2 mr-0 sm:m-0 sm:w-full" style={{ background: 'var(--mm-panel-alt)', opacity: isReady ? 1 : 0.6 }}>
                {r.thumb_video_id ? (
                  // eslint-disable-next-line @next/next/no-img-element -- YouTube 썸네일(외부 호스트)
                  <img
                    src={`https://i.ytimg.com/vi/${r.thumb_video_id}/mqdefault.jpg`}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : null}
                <span className="absolute inset-0 flex items-center justify-center" style={{ background: r.thumb_video_id ? 'rgba(0,0,0,0.25)' : undefined }} aria-hidden>
                  <StatusIcon
                    size={40}
                    // 폰 작은 썸네일에서는 아이콘도 작게
                    strokeWidth={1.75}
                    style={{ color: isReady ? 'var(--mm-yellow)' : 'var(--mm-muted)' }}
                    className={`w-8 h-8 sm:w-10 sm:h-10 ${isReady ? 'transition-transform group-hover:scale-110 drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)]' : ''}`}
                  />
                </span>
                {isReady && (
                  <span
                    className="absolute bottom-1 right-1 sm:bottom-2 sm:right-2 text-xs font-bold px-1.5 sm:px-2 py-0.5 tabular-nums"
                    style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 'var(--mm-radius-chip)' }}
                  >
                    {r.clips_count}클립
                  </span>
                )}
              </div>

              <div className="p-3 space-y-1.5 sm:space-y-2 flex-1 min-w-0">
                {/* 「기록 대기 중」 같은 표시가 붙으면 날짜가 「2026. / 10.10 (토)」로 꺾였다(2026-11-08) — 날짜는 한 줄, 표시가 아래로 */}
                <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                  <div className="font-black text-base sm:text-lg leading-tight whitespace-nowrap" style={{ color: isReady ? 'var(--mm-ink)' : 'var(--mm-ink-soft)' }}>
                    {formatFeedDate(r.date, true)}
                  </div>
                  {statusLabel && (
                    <span
                      className="shrink-0 text-xs font-semibold px-2 py-0.5"
                      style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-muted)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-chip)' }}
                    >
                      {statusLabel}
                    </span>
                  )}
                </div>
                {statusHint && (
                  <p className="hidden sm:block text-xs font-medium break-keep" style={{ color: 'var(--mm-muted)' }}>{statusHint}</p>
                )}

                {/* 막대는 뺐다(2026-11-04 — 숫자 옆 막대 금지 원칙). 숫자만 */}
                {/* 폰은 영상이 빠진 경기가 있을 때만(모두 붙었으면 알릴 것이 없다) */}
                <p className={`text-xs font-semibold ${r.games_with_video >= r.games_count ? 'hidden sm:block' : ''}`} style={{ color: 'var(--mm-muted)' }}>
                  경기 영상 <b className="tabular-nums" style={{ color: 'var(--mm-ink)' }}>{r.games_with_video}</b>/{r.games_count}
                </p>

                {teamRecords.length > 0 ? (
                  // 팀별 W-L — 이긴 팀 노랑
                  <div className="flex items-center gap-1 flex-wrap">
                    {exhibitionOnly && (
                      <span className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>친선</span>
                    )}
                    {teamRecords.slice(0, 6).map(t => {
                      const isWinner = t.wins > t.losses
                      const rec = t.draws > 0 ? `${t.wins}-${t.losses}-${t.draws}` : `${t.wins}-${t.losses}`
                      return (
                        <span
                          key={t.key}
                          className="inline-flex items-center gap-1 text-xs font-semibold px-1.5 py-0.5"
                          style={{
                            background: isWinner ? 'var(--mm-yellow)' : 'var(--mm-panel-alt)',
                            color: isWinner ? 'var(--mm-black)' : 'var(--mm-muted)',
                            border: `1px solid ${isWinner ? 'var(--mm-yellow)' : 'var(--mm-rule)'}`,
                            borderRadius: 'var(--mm-radius-chip)',
                            lineHeight: 1.2,
                          }}
                          aria-label={`${t.name} ${rec}`}
                        >
                          <span className="max-w-[6em] truncate" title={t.name}>{t.name}</span>
                          <span className="tabular-nums font-bold">{rec}</span>
                        </span>
                      )
                    })}
                    {teamRecords.length > 6 && (
                      <span className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>+{teamRecords.length - 6}</span>
                    )}
                  </div>
                ) : r.team_names.length > 0 ? (
                  <div className="text-xs truncate" title={r.team_names.join(' · ')} style={{ color: 'var(--mm-muted)' }}>
                    {r.team_names.slice(0, 4).join(' · ')}
                    {r.team_names.length > 4 ? ` +${r.team_names.length - 4}` : ''}
                  </div>
                ) : null}
              </div>
            </>
          )

          return isReady ? (
            <Link
              key={r.date}
              href={`${hl}?date=${r.date}`}
              scroll
              className="group flex sm:block overflow-hidden mm-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow-strong)]"
              style={cardStyle}
              aria-label={`${formatFeedDate(r.date, true)} 하이라이트 재생 (${r.clips_count}개 클립)`}
            >
              {inner}
            </Link>
          ) : (
            <div key={r.date} className="flex sm:block overflow-hidden" style={cardStyle}>
              {inner}
            </div>
          )
        })}
      </div>
      {rounds.some(r => r.status !== 'ready') && (
        <p className="text-xs mt-2" style={{ color: 'var(--mm-muted)', lineHeight: 1.6 }}>
          <span className="font-bold">클립</span>은 영상 속 시각이 함께 기록된 득점 장면만 세요. 영상이 없는 경기는 재생할 수 없어요.
        </p>
      )}
    </>
  )
}
