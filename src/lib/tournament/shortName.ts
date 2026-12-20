/**
 * 대회 이름 줄이기 (2026-12-20 사용자 「회차는 필요 없고 연도와 대회가 제일 중요 · 목록도 통일성 있게」)
 *
 * 화면에 보이는 대회 이름은 모두 「YYYY 대회이름」 한 모양으로 쓴다.
 *  - 회차(제26회·1차)·괄호 속 날짜·[머리표]·「농구대회」·「전국」·「생활체육」·「토너먼트」·「비선출」은 뺀다.
 *  - 나이 부(40대부·45부·40's)는 남긴다 — 같은 대회의 다른 부를 가르는 말이다.
 *  - 「A : B」 꼴이면 뒤쪽(실제 대회 이름)만.
 * 정본 이름은 DB 그대로다 — 편집 화면은 원래 이름을 쓴다. 화면 표시만 이 함수를 거친다.
 */
const ABBR: Array<[RegExp, string]> = [
  [/문화체육관광부/g, '문체부'],
  [/농구협회장/g, '협회장'],
]

const DROP_WORDS = new Set(['농구대회', '농구', '대회', '전국', '생활체육', '토너먼트', '비선출', '비선출부'])

/** 연도와 이름을 따로 — 연도를 작은 글씨로 따로 보이는 카드용 */
export function tournamentShortParts(name: string, year?: number | null): { year: string | null; title: string } {
  let s = (name ?? '').normalize('NFC').trim()
  if (!s) return { year: year ? String(year) : null, title: s }

  // 머리표 [마스터즈] · 괄호 속 덧말 (6월 21일) · (2026) — 단, 괄호 안이 나이 부면 살린다
  let division = ''
  s = s.replace(/\(([^)]*)\)/g, (_m, inner: string) => {
    const d = inner.match(/\d{2}\s*(대부|부|'s)/)
    if (d && !division) division = d[0].replace(/\s+/g, '')
    return ' '
  })
  s = s.replace(/\[[^\]]*\]/g, ' ')

  // 「스토브리그 비선출부 : 수원시협회장배」 → 뒤쪽
  if (s.includes(':')) {
    const after = s.split(':').pop()!.trim()
    // 앞쪽의 연도는 살린다
    const y = s.match(/(20\d{2})/)
    s = (y ? y[1] + ' ' : '') + after
  }

  // 연도 뽑기 — 이름 안 「2026」·「2026년」 먼저, 없으면 대회 연도
  let yr: string | null = null
  s = s.replace(/(20\d{2})\s*년?/, (_m, y: string) => { yr = y; return ' ' })
  if (!yr && year) yr = String(year)

  // 회차 「제26회」「제 9회」「1차」
  s = s.replace(/제\s*\d+\s*회/g, ' ').replace(/(^|\s)\d+\s*차(?=\s|$)/g, ' ')

  for (const [re, to] of ABBR) s = s.replace(re, to)

  const words = s.split(/\s+/).filter(w => w && !DROP_WORDS.has(w))
  let out = words.join(' ')
  if (division && !out.includes(division)) out += ' ' + division
  out = out.trim()
  if (!out) out = name.trim()
  return { year: yr, title: out }
}

export function tournamentShortName(name: string, year?: number | null): string {
  const { year: y, title } = tournamentShortParts(name, year)
  return y ? `${y} ${title}` : title
}
