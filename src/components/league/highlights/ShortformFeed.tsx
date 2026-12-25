'use client'
// 「숏폼 모음」 (2026-12-05 운영진) — 「숏폼에 담기」로 모은 장면을 한곳에서 이어 본다. 운영진 전용.
//   경기일마다 고르는 칩 + 공용 재생 화면(HighlightsBrowser). 담은 표(league_game_marks)는 그대로 — 읽기만 한다.
//   재생기 아래 「숏폼 담김」을 다시 누르면 빠진다(목록에서는 화면을 다시 열 때 사라진다 — 잘못 눌렀을 때 되돌릴 수 있게).
import { useEffect, useMemo, useState } from 'react'
import { Star } from 'lucide-react'
import { Chip, EmptyState } from '@/components/league/ui'
import BouncingBall from '@/components/league/ui/BouncingBall'
import HighlightsBrowser from '@/components/highlights/HighlightsBrowser'
import { useLeagueEditMode } from '@/contexts/LeagueEditModeContext'
import { formatFeedDate } from './feedFormat'
import type { HighlightClip, HighlightRoundDetail } from '@/lib/highlights/types'

type Loaded = { clips: HighlightClip[]; missing: number }

function toDetail(date: string, clips: HighlightClip[]): HighlightRoundDetail {
  const players = new Map<string, { id: string; name: string; number: number | null; count: number }>()
  const teams = new Map<string, { id: string; name: string; color: string; count: number }>()
  for (const c of clips) {
    if (c.player_id) {
      const p = players.get(c.player_id) ?? { id: c.player_id, name: c.player_name, number: c.player_number, count: 0 }
      p.count++; players.set(c.player_id, p)
    }
    if (c.team_id) {
      const t = teams.get(c.team_id) ?? { id: c.team_id, name: c.team_name, color: c.team_color, count: 0 }
      t.count++; teams.set(c.team_id, t)
    }
  }
  return { date, clips, players: [...players.values()].sort((a, b) => b.count - a.count), teams: [...teams.values()] }
}

export default function ShortformFeed({ leagueId }: { leagueId: string }) {
  const { isEditMode } = useLeagueEditMode()
  const [data, setData] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const [day, setDay] = useState<string | null>(null)   // null = 가장 최근 경기일

  useEffect(() => {
    if (!isEditMode) return
    let alive = true
    fetch(`/api/leagues/${leagueId}/shortform-marks?clips=1`)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then((d: { clips?: HighlightClip[]; missing?: number }) => { if (alive) setData({ clips: d.clips ?? [], missing: d.missing ?? 0 }) })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [isEditMode, leagueId])

  const days = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of data?.clips ?? []) { const d = c.game_day ?? ''; m.set(d, (m.get(d) ?? 0) + 1) }
    return [...m.entries()].map(([date, n]) => ({ date, n })).sort((a, b) => b.date.localeCompare(a.date))
  }, [data])

  if (!isEditMode) return <EmptyState icon={Star} title="운영진 전용 화면" description="숏폼 모음은 운영진만 볼 수 있어요." />
  if (failed) return <EmptyState icon={Star} title="숏폼 모음을 불러오지 못했어요" description="잠시 뒤 다시 열어 주세요." />
  if (!data) return <div className="flex justify-center py-10"><BouncingBall /></div>
  if (data.clips.length === 0) {
    return <EmptyState icon={Star} title="아직 담은 장면이 없어요" description="클립 재생기 아래 「숏폼에 담기」를 누르면 여기에 모여요." />
  }

  const sel = day === 'all' ? 'all' : day && days.some(d => d.date === day) ? day : days[0].date
  const clips = sel === 'all' ? data.clips : data.clips.filter(c => (c.game_day ?? '') === sel)

  return (
    <div className="space-y-16px">
      <div>
        <h2 className="font-black text-lg lg:text-xl break-keep leading-snug" style={{ color: 'var(--mm-ink)' }}>숏폼 모음</h2>
        <p className="text-xs font-semibold mt-4px break-keep" style={{ color: 'var(--mm-muted)' }}>
          <span className="whitespace-nowrap">담은 장면 {data.clips.length}개</span>
          <span aria-hidden> · </span>
          <span className="whitespace-nowrap">경기일 {days.length}일</span>
          <span aria-hidden> · </span>
          <span className="whitespace-nowrap">운영진만 보여요</span>
        </p>
        {data.missing > 0 && (
          <p className="text-xs font-semibold mt-4px break-keep" style={{ color: 'var(--mm-muted)' }}>
            영상이 없어 재생 못 하는 장면 {data.missing}개는 뺐어요.
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-8px" role="toolbar" aria-label="경기일 고르기">
        {days.map(d => (
          <Chip key={d.date} as="button" size="xs" selected={sel === d.date} onClick={() => setDay(d.date)}
            ariaLabel={`${formatFeedDate(d.date, true)} 담은 장면 ${d.n}개`}>
            <span className="whitespace-nowrap">{d.date ? formatFeedDate(d.date) : '날짜 없음'} · {d.n}</span>
          </Chip>
        ))}
        {days.length > 1 && (
          <Chip as="button" size="xs" selected={sel === 'all'} onClick={() => setDay('all')}>
            <span className="whitespace-nowrap">전체 · {data.clips.length}</span>
          </Chip>
        )}
      </div>
      <HighlightsBrowser key={sel} detail={toDetail(sel === 'all' ? '' : sel, clips)} feed={{ preserveParams: ['f'] }} />
    </div>
  )
}
