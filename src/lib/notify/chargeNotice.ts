// 충전 안내 알림 글 — 운영진이 「충전 안내 보내기」를 누르면 이 글이 알림함·폰으로 간다(2026-12-08 운영진).
//   기준 = 비정규 한 번 값. 최소 입금액 = 값 − 잔액(잔액이 이미 넉넉하면 null — 보낼 이유가 없다).
import { resolveTeamId } from '@/lib/league/teamScope'
import { loadWalletConfig, loadBalance } from '@/lib/wallet/wallet'
import type { NoticeInput } from './notices'

export async function chargeNoticeFor(leagueId: string, playerId: string): Promise<NoticeInput | null> {
  const teamId = await resolveTeamId(leagueId)
  const cfg = await loadWalletConfig(teamId)
  const price = cfg?.rules.non_regular_price
  if (!cfg || !price) return null
  const balance = await loadBalance(teamId, playerId)
  const need = price - balance
  if (need <= 0) return null
  const lines = [
    `비정규 참가 ${price.toLocaleString()}P · 내 잔액 ${balance.toLocaleString()}P.`,
    `최소 ${need.toLocaleString()}원 입금.`,
    '본인 이름 입금 시 1분 안 자동 충전.',
    cfg.bank ? cfg.bank : null,
  ].filter(Boolean)
  return { kind: 'charge', title: '포인트 충전 안내', body: lines.join('\n'), path: '/wallet' }
}
