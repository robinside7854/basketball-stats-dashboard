// 좁은 칸(필터 칩 등)에 쓰는 팀 짧은 이름 (2026-12-05 운영진 — 「챗지피지기」가 칩 밖으로 나왔다).
// 표·카드·순위 줄처럼 자리가 넉넉한 곳은 원래 이름을 그대로 쓴다. 긴 팀 이름이 새로 생기면 여기에 한 줄 더한다.
const SHORT: Record<string, string> = {
  '챗지피지기': '챗지피',
}

export function teamChipName(name: string | null | undefined): string {
  if (!name) return ''
  const key = name.normalize('NFC').trim()
  return SHORT[key] ?? name
}

/** 드래프트 무대 팀 이름 글꼴(2026-12-14 검은고딕 — 도현체는 「훕」 등 글자가 없었다) · 이름은 짧은 이름(「챗지피」) */
export const DRAFT_TEAM_FONT = "var(--font-draft-team), 'Pretendard Variable', Pretendard, sans-serif"
export const draftTeamName = teamChipName
