'use client'
// 대회 보드 — 대회형(mode='tournament') 경기묶음의 홈.
//   리그 홈(순위표·라운드)과 다르게, 참가한 대회별 성적(우승/준우승/N강 탈락)이 중심이다.
//   (docs/superpowers/plans/2026-08-05-team-competitions-trial.md, Task 3)
//
// 카드 어휘(패널·룰·그리드 hover)는 highlights 랜딩(하이라이트 라운드 카드 그리드)을 참고했다:
//   src/app/league/[orgSlug]/[leagueId]/highlights/page.tsx
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Trophy, ChevronRight, CalendarRange, UserCheck, Plus, CalendarPlus, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { BasketballLoader } from '@/components/league/BasketballIcons'
import EmptyState from '@/components/league/EmptyState'
import TournamentRosterPanel from '@/components/league/TournamentRosterPanel'
import TournamentFormModal, { type TournamentDraft } from '@/components/league/TournamentFormModal'
import TournamentGameFormModal from '@/components/league/TournamentGameFormModal'
import { ROUND_DEPTH } from '@/lib/tournament/rounds'

// ── 성적 판정 규칙 ────────────────────────────────────────────────
//   판정 로직(getTournamentSummary)은 레거시 트리에서 옮겨왔지만, **라운드 깊이 표는 정본을 쓴다**
//   (`src/lib/tournament/rounds.ts`). 종전에는 이 파일이 표를 복제하고 있었고, 그래서 `준결승` 이
//   795da50b 까지 빠져 있어 준결승까지 간 대회가 8강 탈락으로 표시됐다. 같은 대회가 화면마다
//   다른 성적으로 읽히는 것을 구조적으로 막으려면 표가 한 벌이어야 한다.
const ROUND_ORDER = ROUND_DEPTH

type PlayedGame = { round_label: string | null; ourScore: number; oppScore: number }

function getTournamentSummary(games: PlayedGame[]): { record: string; placement: string } | null {
  // 레거시와 동일한 "치른 경기" 판정: 점수가 하나라도 기록된 경기만(is_complete 는 보지 않는다 —
  // 레거시 Game 타입에는 애초에 이 필드로 필터링하는 로직이 없었다).
  const played = games.filter(g => g.ourScore > 0 || g.oppScore > 0)
  if (played.length === 0) return null

  const wins = played.filter(g => g.ourScore > g.oppScore).length
  const losses = played.filter(g => g.ourScore < g.oppScore).length
  const record = `${wins}승 ${losses}패`

  const roundGames = played.filter(g => g.round_label).sort((a, b) =>
    (ROUND_ORDER[b.round_label!] ?? 0) - (ROUND_ORDER[a.round_label!] ?? 0)
  )
  if (roundGames.length === 0) return { record, placement: '' }

  const topGame = roundGames[0]
  const won = topGame.ourScore > topGame.oppScore

  let placement = ''
  if (topGame.round_label === '결승') {
    placement = won ? '🏆 우승' : '준우승'
  } else if (!won) {
    placement = `${topGame.round_label} 탈락`
  }

  return { record, placement }
}
// ── 판정 규칙 끝 ───────────────────────────────────────────────────────────

type ApiTeam = { id: string; name: string | null; color: string | null; is_external: boolean | null } | null

type ApiGame = {
  id: string
  quarter_id: string | null
  round_label: string | null
  home_score: number | null
  away_score: number | null
  home_team: ApiTeam
  away_team: ApiTeam
}

type ApiQuarter = {
  id: string
  kind: string
  name: string | null
  start_date: string | null
  end_date: string | null
  tournament_type?: string | null
  description?: string | null
}

type TournamentCard = {
  quarter: ApiQuarter
  gamesCount: number
  summary: { record: string; placement: string } | null
}

function fmtDate(iso: string): string {
  const d = new Date(iso + 'T00:00:00')
  return `${d.getMonth() + 1}.${d.getDate()}`
}

function fmtPeriod(start: string | null, end: string | null): string {
  if (!start) return '기간 미정'
  if (!end || end === start) return fmtDate(start)
  return `${fmtDate(start)} ~ ${fmtDate(end)}`
}

export default function TournamentBoard({
  leagueId,
  orgSlug,
}: {
  leagueId: string
  orgSlug: string
}) {
  const { isEditMode, leagueHeaders } = useLeagueEditMode()
  const [quarters, setQuarters] = useState<ApiQuarter[] | null>(null)
  const [games, setGames] = useState<ApiGame[] | null>(null)
  // 참가 인원 등록 패널 — 편집 권한자가 특정 대회 카드에서 열면 그 quarter 를 담는다.
  const [rosterQuarter, setRosterQuarter] = useState<ApiQuarter | null>(null)
  // 대회 등록/수정 모달. `{}` 면 신규, 값이 차 있으면 그 대회를 수정한다.
  const [editing, setEditing] = useState<TournamentDraft | null>(null)
  // 경기 등록 모달 — 어느 대회의 경기인지 담는다.
  const [gameFor, setGameFor] = useState<ApiQuarter | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [qRes, gRes] = await Promise.all([
        fetch(`/api/leagues/${leagueId}/quarters`, { headers: leagueHeaders }),
        fetch(`/api/leagues/${leagueId}/games`, { headers: leagueHeaders }),
      ])
      setQuarters(qRes.ok ? await qRes.json() : [])
      setGames(gRes.ok ? await gRes.json() : [])
    } catch {
      setQuarters([]); setGames([])
    }
    // leagueHeaders 는 매 렌더 새 객체라 의존성에 넣으면 무한 재조회가 된다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leagueId])

  useEffect(() => {
    let cancelled = false
    ;(async () => { await load(); if (cancelled) return })()
    return () => { cancelled = true }
    // isEditMode 가 바뀌면(PIN 입력·로그인) 다시 조회 — 편집 권한 안내 문구가 즉시 반영되도록.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leagueId, isEditMode])

  // 이미 붙어 본 상대 이름 — 경기 등록에서 오타로 같은 팀이 둘로 갈리는 걸 줄인다.
  const knownOpponents = Array.from(new Set(
    (games ?? []).flatMap(g => [g.home_team, g.away_team])
      .filter((t): t is NonNullable<ApiTeam> => !!t && t.is_external === true)
      .map(t => t.name)
      .filter((n): n is string => !!n),
  )).sort((a, b) => a.localeCompare(b, 'ko'))

  async function removeTournament(q: ApiQuarter, gamesCount: number) {
    if (deletingId) return
    // 경기가 붙어 있으면 서버가 409 로 막는다. 화면에서도 먼저 알려 헛클릭을 줄인다.
    if (gamesCount > 0) {
      toast.error(`경기 ${gamesCount}건이 등록된 대회입니다`, { description: '경기를 먼저 삭제해야 대회를 지울 수 있습니다' })
      return
    }
    if (!window.confirm(`"${q.name ?? '이 대회'}" 를 삭제하시겠습니까?`)) return
    setDeletingId(q.id)
    try {
      const res = await fetch(`/api/leagues/${leagueId}/quarters?quarterId=${q.id}`, {
        method: 'DELETE', headers: leagueHeaders,
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j?.error ?? `삭제 실패 (${res.status})`)
      }
      toast.success('대회를 삭제했습니다')
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '삭제 실패')
    } finally {
      setDeletingId(null)
    }
  }

  if (quarters === null || games === null) {
    return (
      <div className="flex justify-center py-16">
        <BasketballLoader size={24} />
      </div>
    )
  }

  // 대회(=league_quarters 중 kind='tournament')만 대상. 최근 대회가 위로 오도록 시작일 내림차순.
  const tournaments = quarters
    .filter(q => q.kind === 'tournament')
    .sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? '') || (a.name ?? '').localeCompare(b.name ?? ''))

  const cards: TournamentCard[] = tournaments.map(q => {
    const qGames = games.filter(g => g.quarter_id === q.id)
    const played: PlayedGame[] = []
    for (const g of qGames) {
      // "우리 팀" = league_teams.is_external=false 인 쪽. 홈/원정 어느 쪽이든 그 점수를 our로 삼는다.
      const homeIsOurs = g.home_team?.is_external === false
      const awayIsOurs = g.away_team?.is_external === false
      if (homeIsOurs) {
        played.push({ round_label: g.round_label, ourScore: g.home_score ?? 0, oppScore: g.away_score ?? 0 })
      } else if (awayIsOurs) {
        played.push({ round_label: g.round_label, ourScore: g.away_score ?? 0, oppScore: g.home_score ?? 0 })
      }
      // 둘 다 외부팀 표시거나 팀 정보가 없으면(데이터 정합성 문제) 집계에서 제외 — 잘못된 성적 표기보다 낫다.
    }
    return { quarter: q, gamesCount: qGames.length, summary: getTournamentSummary(played) }
  })

  if (cards.length === 0) {
    // 이 화면이 회원이 처음 보는 유일한 화면이므로 "데이터가 없습니다" 로 끝내지 않는다.
    // 편집 권한자에게는 바로 등록 버튼을 주고, 일반 회원에게는 "아직 없다" 는 사실만 전한다.
    return (
      <>
        <EmptyState
          Icon={Trophy}
          title="아직 참가한 대회가 없습니다"
          description="여기에 대회를 등록하면 대회별 전적과 최종 성적(우승·준우승·N강 탈락)이 표시됩니다."
          isEditMode={isEditMode}
          editorHint="아래 “대회 등록” 으로 대회명과 기간을 넣으면 바로 경기를 붙일 수 있습니다."
          size="lg"
        />
        {isEditMode && (
          <div className="flex justify-center mt-16px">
            <button
              type="button"
              onClick={() => setEditing({ name: '', start_date: null, end_date: null, tournament_type: null, description: null })}
              className="mm-press inline-flex items-center gap-2 min-h-11 px-5 text-sm font-black rounded-[var(--mm-radius-ctl)] cursor-pointer transition-colors duration-200 hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)]"
              style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-yellow)' }}
            >
              <Plus size={16} aria-hidden />
              대회 등록
            </button>
          </div>
        )}
        {editing && (
          <TournamentFormModal
            leagueId={leagueId}
            initial={editing.name || editing.id ? editing : undefined}
            onClose={() => setEditing(null)}
            onSaved={load}
          />
        )}
      </>
    )
  }

  return (
    <div className="space-y-24px">
      <div className="flex items-start justify-between gap-16px">
        <div className="flex items-center gap-16px min-w-0">
          <Trophy size={24} className="shrink-0" style={{ color: 'var(--mm-yellow-strong)' }} aria-hidden />
          <div className="min-w-0">
            <h1
              className="font-black text-2xl lg:text-4xl"
              style={{ color: 'var(--mm-ink)', letterSpacing: '-0.005em' }}
            >
              대회
            </h1>
            {/* break-keep — 안 주면 375px 에서 "최종 성 / 적" 으로 글자 단위로 끊긴다(실측) */}
            <p className="text-xs lg:text-sm mt-4px font-bold break-keep" style={{ color: 'var(--mm-muted)' }}>
              참가한 대회별 전적 · 최종 성적
            </p>
          </div>
        </div>
        {isEditMode && (
          <button
            type="button"
            onClick={() => setEditing({ name: '', start_date: null, end_date: null, tournament_type: null, description: null })}
            className="mm-press shrink-0 inline-flex items-center gap-1.5 min-h-11 px-4 text-sm font-black rounded-[var(--mm-radius-ctl)] cursor-pointer transition-colors duration-200 hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)]"
            style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: '1px solid var(--mm-yellow)' }}
          >
            <Plus size={16} aria-hidden />
            대회 등록
          </button>
        )}
      </div>

      <div className="grid gap-16px sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ quarter: q, gamesCount, summary }) => {
          const isChampion = summary?.placement.includes('우승') && !summary.placement.includes('준우승')
          const clickable = gamesCount > 0
          const cardStyle: React.CSSProperties = {
            background: 'var(--mm-panel)',
            border: '1px solid var(--mm-rule)',
            borderRadius: '4px',
          }

          const cardInner = (
            <>
              <div className="flex items-start justify-between gap-8px">
                <div className="min-w-0">
                  <div
                    className="font-bold text-lg break-keep"
                    style={{ color: 'var(--mm-ink)', letterSpacing: '-0.005em', lineHeight: 1.2, wordBreak: 'break-word' }}
                  >
                    {q.name ?? '이름 없는 대회'}
                  </div>
                  <div
                    className="mt-4px flex items-center gap-4px text-xs font-bold"
                    style={{ color: 'var(--mm-muted)' }}
                  >
                    <CalendarRange size={14} aria-hidden />
                    {fmtPeriod(q.start_date, q.end_date)}
                  </div>
                </div>
                {isChampion && (
                  <Trophy size={20} className="shrink-0" style={{ color: 'var(--mm-yellow-strong)' }} aria-hidden />
                )}
              </div>

              <div className="mt-16px flex items-center gap-8px flex-wrap">
                {summary ? (
                  <>
                    <span
                      className="inline-flex items-center text-xs font-black tracking-wide px-2 py-1 rounded"
                      style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)' }}
                    >
                      {summary.record}
                    </span>
                    {summary.placement && (
                      <span
                        className="inline-flex items-center text-xs font-black tracking-wide px-2 py-1 rounded"
                        style={{
                          background: isChampion ? 'var(--mm-yellow)' : 'var(--mm-panel-alt)',
                          color: isChampion ? 'var(--mm-black)' : 'var(--mm-muted)',
                          border: `1px solid ${isChampion ? 'var(--mm-yellow)' : 'var(--mm-rule)'}`,
                        }}
                      >
                        {summary.placement}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-xs font-bold" style={{ color: 'var(--mm-muted)' }}>
                    {gamesCount > 0 ? '결과 대기 중' : '경기 예정'}
                  </span>
                )}
              </div>

              {clickable && (
                <div className="mt-16px">
                  {/* 줄바꿈 금지 — 3열 그리드에서 카드가 좁아 "경기 목 / 록" 으로 쪼개졌었다 */}
                  <span
                    className="inline-flex items-center gap-4px text-xs font-bold whitespace-nowrap"
                    style={{ color: 'var(--mm-yellow-strong)', letterSpacing: '0.06em' }}
                  >
                    경기 목록 <ChevronRight size={14} aria-hidden />
                  </span>
                </div>
              )}

              {isEditMode && (
                // 액션은 **별도 행**으로 내린다. 링크와 같은 줄에 두면 버튼 4개에 밀려
                // 링크가 두 줄로 깨지고 카드 높이가 카드마다 달라진다(실측).
                // cardInner 가 Link 안에 들어갈 수 있어 클릭이 그 위로 새면 경기 목록으로
                // 이동해버린다 — 버튼 클릭은 각자의 패널만 열어야 하므로 아래에서 끊는다.
                <div
                  className="mt-16px pt-16px flex items-center gap-4px flex-wrap"
                  style={{ borderTop: '1px dashed var(--mm-rule)' }}
                >
                  <CardAction
                    Icon={CalendarPlus} label="경기 추가"
                    ariaLabel={`${q.name ?? '대회'} 경기 추가`}
                    onClick={() => setGameFor(q)}
                  />
                  <CardAction
                    Icon={UserCheck} label="참가 등록"
                    ariaLabel={`${q.name ?? '대회'} 참가 인원 등록`}
                    onClick={() => setRosterQuarter(q)}
                  />
                  <CardAction
                    Icon={Pencil} label="수정"
                    ariaLabel={`${q.name ?? '대회'} 정보 수정`}
                    onClick={() => setEditing({
                      id: q.id,
                      name: q.name ?? '',
                      start_date: q.start_date,
                      end_date: q.end_date,
                      tournament_type: q.tournament_type ?? null,
                      description: q.description ?? null,
                    })}
                  />
                  <CardAction
                    Icon={Trash2} label="삭제"
                    ariaLabel={`${q.name ?? '대회'} 삭제`}
                    disabled={deletingId === q.id}
                    onClick={() => removeTournament(q, gamesCount)}
                  />
                </div>
              )}
            </>
          )

          // 대회 → 그 대회 경기 목록(일정 화면, 대회 필터). UUID leagueId 로도 미들웨어가
          // slug 로 301 리다이렉트해 정상 동작한다 — 이 파일의 다른 전환 링크(otherLeagues)와
          // 같은 방식(page.tsx 참조). schedule 화면은 아직 quarter 쿼리스트링을 읽지 않지만,
          // 갖춰지면 바로 딥링크가 되도록 남겨둔다.
          if (clickable) {
            return (
              <Link
                key={q.id}
                href={`/league/${orgSlug}/${leagueId}/schedule?quarter=${q.id}`}
                className="group block p-4 min-h-11 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_36px_-8px_rgba(0,0,0,0.20)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)]"
                style={cardStyle}
                aria-label={`${q.name ?? '대회'} 경기 목록`}
              >
                {cardInner}
              </Link>
            )
          }
          return (
            <div key={q.id} className="block p-16px" style={cardStyle}>
              {cardInner}
            </div>
          )
        })}
      </div>

      {rosterQuarter && (
        <TournamentRosterPanel
          leagueId={leagueId}
          quarterId={rosterQuarter.id}
          quarterName={rosterQuarter.name ?? '대회'}
          onClose={() => setRosterQuarter(null)}
        />
      )}

      {editing && (
        <TournamentFormModal
          leagueId={leagueId}
          initial={editing.id ? editing : undefined}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      )}

      {gameFor && (
        <TournamentGameFormModal
          leagueId={leagueId}
          quarterId={gameFor.id}
          quarterName={gameFor.name ?? '대회'}
          startDate={gameFor.start_date}
          endDate={gameFor.end_date}
          knownOpponents={knownOpponents}
          onClose={() => setGameFor(null)}
          onSaved={load}
        />
      )}
    </div>
  )
}

// 카드 안의 작은 조작 버튼. 네 개가 같은 모양이라 한 곳에 둔다 —
//   따로 쓰면 터치 영역·포커스 링이 버튼마다 어긋난다.
function CardAction({
  Icon, label, ariaLabel, onClick, disabled,
}: {
  Icon: typeof UserCheck
  label: string
  ariaLabel: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClick() }}
      className="mm-press inline-flex items-center gap-1 min-h-11 px-2.5 text-xs font-bold whitespace-nowrap rounded-[var(--mm-radius-ctl)] cursor-pointer transition-colors duration-200 hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)]"
      style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink-soft)', border: '1px solid var(--mm-rule)' }}
      aria-label={ariaLabel}
    >
      <Icon size={14} aria-hidden />
      {label}
    </button>
  )
}
