'use client'

// 선수 카드 미니 탭 — 세로 스크롤이 과도하게 길어지는 문제 해결용 (2026-08-03)
// (2026-10-26) 6탭 → 4탭: 요약(지난 경기일·하루 평균·요즘 흐름) / 기록(일별·월별·분기별) /
//   플레이스타일(다이나믹 듀오 포함) / 커리어 하이. 폰에서도 한 줄(4칸)로 들어간다.
// sticky 로 붙여 스크롤 중에도 탭 전환이 가능하도록 한다.

export type PlayerTabKey = 'summary' | 'records' | 'style' | 'duo' | 'career' | 'awards'

export const PLAYER_TABS: { key: PlayerTabKey; label: string }[] = [
  { key: 'summary', label: '요약' },
  { key: 'records', label: '기록 추이' },
  { key: 'style',   label: '플레이스타일' },
  { key: 'awards',  label: '수상' },  // 2026-12-26 운영진 — 개인 수상 실적 전부
  // 「듀오」 탭은 2026-12-04 운영진 결정으로 플레이스타일 맨 아래로 다시 합쳤다(상위 3명)
  // 「커리어 하이」 탭은 리뉴얼 R3(2026-10-31)에서 요약 「더 보기」 안으로 옮겼다 — 탭 4 → 3
]

export default function PlayerMiniTabs({
  active,
  onChange,
  available,
  topOffset = 52,
  period,
}: {
  /** 지금 보는 기간(「26.4Q」·「전체」) — 탭 줄 오른쪽에 붙박이 */
  period?: string
  active: PlayerTabKey
  onChange: (key: PlayerTabKey) => void
  /** 데이터가 있어 노출 가능한 탭 (미지정 시 전체 노출) */
  available?: Set<PlayerTabKey>
  /** 상단 sticky 액션바 높이 — 그 바로 밑에 붙도록 */
  topOffset?: number
}) {
  const tabs = available ? PLAYER_TABS.filter(t => available.has(t.key)) : PLAYER_TABS
  if (tabs.length <= 1) return null

  return (
    <div
      className="sticky z-10 px-16px pt-4px"
      style={{
        top: topOffset,
        background: 'var(--mm-panel)',
        borderBottom: '1px solid var(--mm-rule)',
      }}
      role="tablist"
      aria-label="선수 카드 섹션"
    >
      <div className="flex items-center gap-8px">
      <div className="flex-1 min-w-0 flex gap-4px">
        {tabs.map(t => {
          const isActive = t.key === active
          return (
            <button
              key={t.key}
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(t.key)}
              // 밑줄 탭 — 아래 기간 칩·고르기와 다른 모양(2026-12-03 운영진 「칩이 8개 넘는 것처럼 보인다」)
              className="flex-[1_1_auto] whitespace-nowrap px-1.5 min-h-11 text-sm font-black leading-tight break-keep text-center cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-yellow)] focus-visible:ring-offset-1"
              style={isActive
                ? { background: 'transparent', color: 'var(--mm-ink)', borderBottom: '3px solid var(--mm-ink)' }
                : { background: 'transparent', color: 'var(--mm-muted)', borderBottom: '3px solid transparent' }
              }
            >
              {t.label}
            </button>
          )
        })}
      </div>
      {period && (
        <span className="shrink-0 px-8px py-4px text-xs font-black whitespace-nowrap tabular-nums" aria-label={`기간 ${period}`}
          style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', borderRadius: 4 }}>{period}</span>
      )}
      </div>
    </div>
  )
}
