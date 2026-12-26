// 상마다 그림 하나 (2026-12-26 운영진 「수상별로 아이콘」) — 어워즈 화면·선수 카드(머리 알약·수상 탭)가 같이 쓴다.
//   새 상을 만들면 여기 한 줄. 표에 없는 상은 트로피.
import { createElement } from 'react'
import {
  ArrowDownToLine, BicepsFlexed, CalendarCheck, CircleDot, Crosshair, Crown, Flame, Gift, Handshake, Lock, Medal, MoveUpRight,
  PartyPopper, Puzzle, Share2, Shield, ShieldCheck, ShieldHalf, Sprout, Star, Target, TrendingUp, Trophy, Zap, type LucideIcon, type LucideProps,
} from 'lucide-react'

const AWARD_ICON: Record<string, LucideIcon> = {
  // 시즌 시상
  mvp: Crown, first: Star, second: Medal, def_first: ShieldCheck, def_second: ShieldHalf,
  dpoy: Lock, xfactor: Puzzle, mip: TrendingUp, rookie: Sprout, sportsmanship: Handshake, unselfish: Gift, mood: PartyPopper, ironman: BicepsFlexed,
  // 기록상
  pts: Flame, reb: ArrowDownToLine, ast: Share2, stl: Zap, blk: Shield, fg3m: Target, perfect: CalendarCheck,
  // 구역별
  lu: MoveUpRight, ds: CircleDot, md: Crosshair, fg3: Target,
}
export function AwardIcon({ award, ...props }: LucideProps & { award: string }) {
  return createElement(AWARD_ICON[award] ?? Trophy, props)
}
