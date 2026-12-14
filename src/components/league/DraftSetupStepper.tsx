'use client'
// 「드래프트 설정」 — 어드민·CEO 전용 (2026-12-14 운영진 「버튼·메뉴가 많아 헷갈린다」 정리)
//
//   두 칸을 맞붙은 판으로 고른다(접었다 폈다 하는 칸을 겹겹이 두지 않는다):
//     · 팀장·선수 — 팀장과 참여 선수(세션 만들기·저장). 준비 체크가 시작되면 잠긴다.
//     · 진행 설정 — 드래프트 링크 · 목소리 · 채팅 · 참관인 · 추첨 확률 · 픽 시간(세션이 있을 때만)
//   분기는 화면 맨 위 분기 판에서 고른다(종전 「① 분기」 칸 · PC 왼쪽 단계 목록은 같은 걸 두 번 보여서 지웠다).
//   진행(준비 체크·추첨·지명)은 아래 진행 화면에서만 한다.
import { useState, useEffect, type ReactNode } from 'react'
import DraftSessionControl from './DraftSessionControl'
import { SegBoard } from './ui/SegBoard'
import type { Quarter } from '@/types/league'

interface Team { id: string; name: string; color: string }

interface Props {
  leagueId: string
  quarters: Quarter[]
  selectedQid: string | null
  teams: Team[]
  /** 인증 헤더 — 쿠키 인증이라 Content-Type 정도만 실린다 */
  authHeaders?: Record<string, string>
  /** (예전 분기 칸용 — 지금은 화면 맨 위 분기 판이 맡는다) */
  onQuarterCreated?: (newQuarterId: string) => void
  /** 팀명·색상이 바뀌었을 때 부모가 팀 목록을 다시 읽도록 */
  onTeamsChanged?: () => void
  /** 세션이 바뀌었을 때(생성·삭제·저장) 부모 갱신 */
  onSessionChanged?: () => void
  /** 「진행 설정」 칸 내용(세션이 있을 때만) */
  ops?: ReactNode
  /** 진행 중 — 팀장·선수 편집을 잠근다 */
  editLocked?: boolean
}

type Tab = 'session' | 'ops'

export default function DraftSetupStepper({
  leagueId,
  selectedQid,
  teams,
  authHeaders = {},
  onSessionChanged,
  ops,
  editLocked = false,
}: Props) {
  const [tabRaw, setTab] = useState<Tab | null>(null)
  // 분기를 바꾸면 처음 칸으로
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 분기가 바뀐 순간 한 번
  useEffect(() => { setTab(null) }, [selectedQid])
  // 기본 = 팀장·선수 · 잠긴 뒤(준비 체크~)에는 진행 설정
  const tab: Tab = !ops ? 'session' : (tabRaw ?? (editLocked ? 'ops' : 'session'))

  return (
    <div className="space-y-4">
      {ops && (
        <SegBoard<Tab> ariaLabel="드래프트 설정 칸" full value={tab} onChange={setTab}
          items={[{ key: 'session', label: '팀장·선수' }, { key: 'ops', label: '진행 설정' }]} />
      )}
      {tab === 'session' ? (
        editLocked ? (
          <p className="text-sm text-[var(--mm-ink-soft)] break-keep">준비 체크가 시작돼 바꿀 수 없어요.</p>
        ) : selectedQid ? (
          <DraftSessionControl
            leagueId={leagueId}
            quarterId={selectedQid}
            teams={teams}
            authHeaders={authHeaders}
            section="editor"
            onChanged={() => { onSessionChanged?.() }}
          />
        ) : null
      ) : ops}
    </div>
  )
}
