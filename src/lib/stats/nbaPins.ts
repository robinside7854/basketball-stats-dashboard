// 「닮은 NBA 선수」 1위를 운영진이 정한 사람 — 계산 결과보다 먼저(선수 카드 · 리캡 공용). 2·3위부터는 계산 순서 그대로.
//   이름은 nbaComps.ts 의 풀에 있는 그대로 적는다(시험이 확인).
export const NBA_PINS: Record<string, string> = {
  '2077658c-8f5f-40c7-9f6f-0b56e1c60041': '러셀 웨스트브룩', // 문상혁 — 릴스에서 웨스트브룩으로 소개(2026-12-25 운영진)
}

export function pinFirst<T extends { comp: { name: string } }>(matches: T[], pin: string | null | undefined): T[] {
  const i = pin ? matches.findIndex(m => m.comp.name === pin) : -1
  return i <= 0 ? matches : [matches[i], ...matches.slice(0, i), ...matches.slice(i + 1)]
}
