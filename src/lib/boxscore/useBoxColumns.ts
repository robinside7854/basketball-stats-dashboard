'use client'
// 박스스코어에 보일 열 — 운영진이 정한 동호회 기본값(settings.boxscore_cols) 하나. 없으면 null(종전 열).
//   (2026-12-25 운영진 「회원은 못 바꾸고 운영진만」 — 기기별 저장은 없앴다)
import { useClub } from '@/contexts/ClubContext'
import { cleanBoxCols, type BoxColKey } from './columns'

export function useBoxColumns(): { cols: BoxColKey[] | null } {
  return { cols: cleanBoxCols(useClub().settings.boxscore_cols) }
}
