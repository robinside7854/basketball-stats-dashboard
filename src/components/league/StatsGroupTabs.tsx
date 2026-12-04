'use client'
// 「스탯」 탭 서브탭 줄 — 리더보드 · 명단 · 팀 (기록실은 2026-12-04 삭제).
import LeagueGroupTabs from './LeagueGroupTabs'
import { getStatsGroupTabs, type StatsTabKey } from './statsTabs'

export default function StatsGroupTabs({ base, active }: { base: string; active: StatsTabKey }) {
  return <LeagueGroupTabs tabs={getStatsGroupTabs(base, active)} />
}
