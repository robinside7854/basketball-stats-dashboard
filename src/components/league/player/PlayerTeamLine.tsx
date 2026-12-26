// 선수 카드 머리의 소속팀 (2026-10-16 사용자 피드백 — 「카드 어디에도 소속팀이 없다」).
//   · PlayerTeamLine — 현 소속팀(지금 분기 기준)을 가장 먼저 크게: 팀명, 비정규면 「비정규」(팀 색 점은 2026-12-04 팀 색 폐지로 뺐다).
//   · 분기별 소속은 기간 판의 분기 칸 아래 작은 글씨로 합쳤다(2026-12-26 운영진, PlayerQuickViewModal 의 quarterTeam).
//   데이터는 detail 라우트의 current_team / team_history — 팀명은 (team_id, quarter_id) 정체성으로 이미 풀려 온다.
import Chip from '@/components/league/ui/Chip'

export interface TeamHistoryEntry {
  quarter_id: string
  /** `26.3Q` */
  label: string
  /** 분기 소속은 있는데 팀이 비어 있으면(비정규) null */
  team_name: string | null
  color: string | null
  is_regular: boolean
}
export type CurrentTeam = TeamHistoryEntry

export default function PlayerTeamLine({ team, className = '' }: { team: CurrentTeam; className?: string }) {
  return (
    <div className={`flex items-center gap-8px flex-wrap min-w-0 ${className}`}>
      <span className="font-jersey text-lg sm:text-xl font-black leading-tight break-keep" style={{ color: 'var(--mm-ink)' }}>
        {team.team_name ?? '소속 팀 없음'}
      </span>
      {!team.is_regular && <Chip tone="accent">비정규</Chip>}
      <span className="sr-only">{team.label} 소속</span>
    </div>
  )
}
