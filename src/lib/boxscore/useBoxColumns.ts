'use client'
// 박스스코어에 보일 열 — 이 기기에서 고른 것 → 동호회 기본값(운영진이 저장) → null(종전 열)
import { useEffect, useState } from 'react'
import { useClub } from '@/contexts/ClubContext'
import { cleanBoxCols, type BoxColKey } from './columns'

const LS = 'box:cols'
const EVT = 'box-cols-change'

export function readDeviceCols(): BoxColKey[] | null {
  try { return cleanBoxCols(JSON.parse(localStorage.getItem(LS) ?? 'null')) } catch { return null }
}
export function writeDeviceCols(v: BoxColKey[] | null) {
  try { if (v) localStorage.setItem(LS, JSON.stringify(v)); else localStorage.removeItem(LS) } catch { /* 저장 못 하면 이번 화면만 */ }
  window.dispatchEvent(new Event(EVT))
}

export function useBoxColumns(): { cols: BoxColKey[] | null; device: BoxColKey[] | null; club: BoxColKey[] | null } {
  const club = cleanBoxCols(useClub().settings.boxscore_cols)
  const [device, setDevice] = useState<BoxColKey[] | null>(null)
  useEffect(() => {
    const sync = () => setDevice(readDeviceCols())
    sync()
    window.addEventListener(EVT, sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener(EVT, sync); window.removeEventListener('storage', sync) }
  }, [])
  return { cols: device ?? club, device, club }
}
