// 클러치샷 종류 판정 (2026-07-18)
//   · 슛한 팀 관점의 own/opp 스코어 (before/after) 로 판정
//   · tie      · own_before < opp_before  AND own_after === opp_after
//   · reversal · own_before <= opp_before AND own_after > opp_after (지고 있거나 동점 → 앞섬)
//   · dagger   · own_before > opp_before  AND (own_after - opp_after) > (own_before - opp_before)
//   · chase    · own_before < opp_before  AND own_after < opp_after (여전히 지지만 격차 축소)
//   · winning  · reversal + 이 슛으로 스코어 확정(=이후 득점 없음) + 우리 팀 승리 — 별도 업그레이드
export type ClutchKind = 'tie' | 'chase' | 'reversal' | 'dagger'
export function classifyClutchKind(
  hb: number, ab: number,
  ha: number, aa: number,
  isHomeShooter: boolean,
): ClutchKind {
  const ownB = isHomeShooter ? hb : ab
  const oppB = isHomeShooter ? ab : hb
  const ownA = isHomeShooter ? ha : aa
  const oppA = isHomeShooter ? aa : ha
  const diffB = ownB - oppB
  const diffA = ownA - oppA
  if (diffB < 0 && diffA === 0) return 'tie'
  if (diffB <= 0 && diffA > 0)  return 'reversal'
  if (diffB > 0  && diffA > diffB) return 'dagger'
  return 'chase'  // 사실상 남은 케이스 = 여전히 지고 있으나 좁힘 (혹은 fallback)
}
