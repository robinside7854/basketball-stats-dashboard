'use client'
// 「스탯」 탭 서브탭 줄 — 리더보드 · 명단 · 팀 (기록실은 2026-12-04 삭제).
import { useClub } from '@/contexts/ClubContext'
import LeagueGroupTabs from './LeagueGroupTabs'
import { getStatsGroupTabs, type StatsTabKey } from './statsTabs'

export default function StatsGroupTabs({ base, active }: { base: string; active: StatsTabKey }) {
  const { features } = useClub()
  return <LeagueGroupTabs tabs={getStatsGroupTabs(base, active, { teams: features.team_stats, awards: features.awards })} />
}
