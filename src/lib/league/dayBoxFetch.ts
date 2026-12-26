// 하루 박스스코어 요청 — 날짜 카드를 누르는 순간(ReportOpen) 미리 받기 시작하고, 화면(BoxscoreContent)이 그 결과를 이어받는다.
//   미리 받은 것은 한 번만, 10초 안에만 쓴다(그 뒤로는 늘 새로 받는다).
const FRESH_MS = 10_000
const early = new Map<string, { at: number; res: Promise<Response> }>()
const urlOf = (leagueId: string, date: string) => `/api/leagues/${leagueId}/daily-boxscore?date=${date}`

export function prefetchDayBox(leagueId: string, date: string) {
  const url = urlOf(leagueId, date)
  const res = fetch(url)
  res.catch(() => {}) // 실패는 이어받는 쪽이 다룬다
  early.clear()
  early.set(url, { at: Date.now(), res })
}

export function fetchDayBox(leagueId: string, date: string): Promise<Response> {
  const url = urlOf(leagueId, date)
  const hit = early.get(url)
  early.delete(url)
  return hit && Date.now() - hit.at < FRESH_MS ? hit.res.then(r => r.clone()) : fetch(url)
}
