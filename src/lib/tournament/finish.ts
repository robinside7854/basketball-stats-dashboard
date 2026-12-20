// 대회 성적 한 벌(2026-12-20 파란날개 리뉴얼 3단계) — 대회 탭 카드와 홈 「LAST TOURNAMENT」·「대회 기록」이 같이 쓴다.
//   가장 깊이 간 경기(정본 ROUND_DEPTH)로 판정: 결승 승 = 우승 · 결승 패 = 준우승 · 그 밖의 패 = 「N강 탈락」.
//   아직 이기고 있거나(진행 중) 라운드가 없으면 빈 글자.
import { ROUND_DEPTH } from './rounds'

export type FinishGame = { round?: string | null; our_score: number; opponent_score: number }

export function tournamentFinish(games: FinishGame[]): { wins: number; losses: number; placement: string } | null {
  const played = games.filter(g => g.our_score > 0 || g.opponent_score > 0)
  if (played.length === 0) return null
  const wins = played.filter(g => g.our_score > g.opponent_score).length
  const losses = played.filter(g => g.our_score < g.opponent_score).length
  const roundGames = played.filter(g => g.round).sort((a, b) =>
    (ROUND_DEPTH[b.round!] ?? 0) - (ROUND_DEPTH[a.round!] ?? 0))
  if (roundGames.length === 0) return { wins, losses, placement: '' }
  const top = roundGames[0]
  const won = top.our_score > top.opponent_score
  let placement = ''
  if (top.round === '결승') placement = won ? '우승' : '준우승'
  else if (!won) placement = `${top.round} 탈락`
  return { wins, losses, placement }
}
