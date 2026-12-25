// 시즌 리캡 화면에 넘기는 모양 (2026-12-21 운영진)
import type { HighlightClip } from '@/lib/highlights/types'
import type { PlayStyle } from '@/lib/stats/playStyle'

export type RecapMonth = { month: number; played: number; open: number }
export type RecapRecord = { w: number; l: number; d: number; rate: number | null }
export type RecapTotals = { pts: number; reb: number; ast: number; stl: number; blk: number; fgm: number; fg3m: number; ftm: number; tov: number }
/** 리그 평균 비교 한 줄 — dots = 순위에 드는 선수 모두의 값(이름 없음) */
export type RecapCompare = { key: string; label: string; unit: string; me: number; avg: number; dots: number[]; rank: number; total: number; lowBetter: boolean }
export type RecapTrait = { key: string; label: string; unit: string; me: number; avg: number; rank: number; total: number; tip?: string }
/** rank = 올해 리그의 모든 하루 기록(게스트 제외) 가운데 몇 번째인가 — 같은 값은 같은 순서 */
export type RecapBest = { key: string; label: string; unit: string; value: number; date: string; rank: number }
export type RecapMate = {
  id: string; name: string; photo_url: string | null
  games: number; w: number; l: number; d: number; rate: number | null
}
export type RecapBuddy = RecapMate & { given: number; taken: number; givenPts: number; takenPts: number }
export type RecapRival = RecapMate & {
  /** 그 선수의 경기당 득점+리바운드+어시스트 — 나를 만났을 때 / 다른 상대일 때 */
  sumVsMe: number; sumOther: number
  /** 그 선수의 승률(%) — 나를 만났을 때 / 다른 상대일 때 */
  rateVsMe: number | null; rateOther: number | null
  /** 나를 만나면 더 잘하는가(아니면 전적이 팽팽했거나 가장 많이 맞붙은 상대) */
  hot: boolean
}
/** 이긴 경기 · 진 경기의 경기당 기록. winKey = 이길 때 가장 돋보인 것, lossKey = 질 때 가장 나빠진 것(없으면 null) */
export type RecapWinLoss = {
  wins: number; losses: number
  rows: { key: string; label: string; unit: string; win: number; loss: number }[]
  winKey: string | null; lossKey: string | null
}
/** 더블더블(하루 두 부문 10 이상 · 트리플더블 날은 뺀다) — 내 것과 리그에서 얼마나 드문지 */
export type RecapDouble = {
  mine: number; rank: number
  kinds: { label: string; n: number }[]
  /** 올해 리그: 더블더블 수 · 선수들이 코트에 나온 날을 모두 더한 수 · 해낸 사람 · 전체 회원 */
  leagueDd: number; leagueDays: number; doers: number; players: number
}
/** 분기 하루 평균. score = 득점+리바운드+어시스트×1.2+(스틸+블록)×2 · rank = 그 점수의 그 분기 순위(출전 자격자끼리, 없으면 null) · tops = 그 분기 5위 안에 든 부문 */
/** team = 그 분기 소속 팀 이름, 여러 팀에서 골고루 뛴 비정규 회원은 '비정규' */
export type RecapQuarter = { team: string; label: string; gp: number; pts: number; reb: number; ast: number; stl: number; blk: number; score: number; rank: number | null; tops: { label: string; rank: number }[] }
export type RecapClutchKind = 'winning' | 'reversal' | 'tie' | 'dagger' | 'chase'
/** 클러치샷 = 하이라이트 「클러치」와 같은 판정(마지막 2분 · 슛 전 6점 차 이내 · 슛 뒤 3점 차 이내) */
export type RecapClutch = {
  n: number; rank: number; players: number
  /** 클러치샷을 넣은 경기의 결과 */
  record: RecapRecord
  kinds: { kind: RecapClutchKind; n: number }[]
  top: { id: string; date: string; vs: string; shot: string; kind: RecapClutchKind; before: [number, number]; after: [number, number]; assist: string | null }[]
}
export type RecapNba = { name: string; team: string; color: string; legend: boolean; role: string; strengths: string[]; shot: string | null; photo: string | null }
export type RecapZone = { m: number; a: number; fg_pct: number }
export type RecapClip = HighlightClip & { recap_tags: string[] }

export type RecapData = {
  year: number
  /** 어디까지 반영됐나 — 마지막으로 마감된 경기일 */
  through: string
  player: { id: string; name: string; position: string | null; photo_url: string | null }
  /** 동호회 전체의 한 해 — 게스트까지 모두 더한 숫자 */
  club: { games: number; days: number; members: number; guests: number; pts: number; reb: number; ast: number; stl: number; blk: number; fg3m: number } | null
  days: number
  /** 나온 날 수 순위 — 뛴 회원 모두 가운데(없으면 0) */
  daysRank: number
  totalDays: number
  /** 처음 나온 날부터 열린 날 — 출석률 분모 */
  joinedDays: number
  games: number
  /** 평균 비교 자격(열린 날의 30%) */
  qualified: boolean
  minDays: number
  months: RecapMonth[]
  streak: number
  record: RecapRecord
  bestMonth: { month: number; w: number; l: number; rate: number } | null
  /** 가장 여러 날 뛴 팀(분기마다 이름이 바뀌므로 이름으로 묶는다) */
  mainTeam: { name: string; days: number; games: number } | null
  totals: RecapTotals
  /** 올해 합계 순위 — 기록이 있는 회원 모두 가운데. 0 이거나 턴오버면 없음 */
  totalRanks: Partial<Record<keyof RecapTotals, number>>
  tovPerDay: number
  compare: RecapCompare[]
  strengths: RecapTrait[]
  homework: RecapTrait[]
  /** 이긴 경기의 나 · 진 경기의 나 */
  winLoss: RecapWinLoss | null
  zones: { post: RecapZone; layup: RecapZone; mid: RecapZone; three: RecapZone }
  zoneAvg: { post: number; layup: number; mid: number; three: number }
  /** 구역별 리그 순위(없으면 0) — pct = 성공률(출전 자격 + 구역 최소 시도를 채운 사람끼리) · made = 넣은 수(뛴 회원 모두) */
  zoneRanks: Record<'post' | 'layup' | 'mid' | 'three', { pct: number; made: number }>
  bests: RecapBest[]
  dd: RecapDouble
  tripleDoubles: { date: string; parts: { label: string; value: number }[] }[]
  /** 올해 리그 전체 트리플더블 날 수 */
  leagueTd: number
  /** 나와 함께 가장 많이 이긴 네 명(승률 장의 다섯 명 그림) */
  five: { id: string; name: string }[]
  buddy: RecapBuddy | null
  /** 나에게 득점을 가장 많이 만들어 준 동료(내가 받은 패스 점수) — 절친과 같은 사람일 수 있다 */
  maker: RecapBuddy | null
  charm: RecapMate | null
  rival: RecapRival | null
  quarters: RecapQuarter[]
  bestQuarter: string | null
  /** 득점 방식 · 수비 · 리바운드 — 선수 카드 「플레이스타일」과 같은 계산(올해 전체) */
  style: PlayStyle | null
  nba: RecapNba[]
  clutch: RecapClutch
  clips: RecapClip[]
  clipTotal: number
  awards: { label: string; title: string }[]
  rings: { label: string; team: string }[]
  headline: string
  /** 다음 해 1분기 팀 배정 — 내 팀이 정해졌을 때만. teams = 절친·라이벌 등 리캡에 나오는 사람 가운데 팀이 정해진 사람(id → 팀 이름) */
  next: { label: string; mine: string; teams: Record<string, string> } | null
}
