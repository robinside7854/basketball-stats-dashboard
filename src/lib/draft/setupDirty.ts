'use client'
// 드래프트 설정에 저장 안 된 변경이 있는지(2026-12-12 운영진 — 위에 있던 「설정 저장」을 못 누르고 시작했다).
// 설정 칸(DraftSessionControl)이 알리고, 진행 화면의 「드래프트 시작」이 이 값을 보고 막는다. 같은 화면 안에서만 쓴다.
import { useSyncExternalStore } from 'react'

let dirty = false
const subs = new Set<() => void>()

export function setDraftSetupDirty(v: boolean) {
  if (dirty === v) return
  dirty = v
  subs.forEach(f => f())
}
export function isDraftSetupDirty() { return dirty }
function subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f) } }
export function useDraftSetupDirty() {
  return useSyncExternalStore(subscribe, () => dirty, () => false)
}
/** 저장 칸으로 데려간다 — 시작을 막을 때 */
export function scrollToDraftSave() {
  if (typeof document === 'undefined') return
  document.getElementById('draft-setup-save')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
