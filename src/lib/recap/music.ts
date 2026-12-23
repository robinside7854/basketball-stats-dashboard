'use client'
// 리캡 배경음악 (2026-12-22 운영진) — 곡 하나를 되풀이한다.
//   · 브라우저는 누르기 전 소리를 막는다 → 반드시 「소리 켜고 보기」를 누른 그 순간에 play() 를 부른다.
//   · 멈추는 때 = 하이라이트 영상이 도는 동안(소리가 겹친다) · 폰 화면을 끄거나 다른 앱으로 갔을 때 · 리캡을 닫을 때.
//   · 운영진이 「다른 선수 보기」로 넘어가면 처음부터 다시 — 소리 고르기 · 곡 · 여는 장면 모두(restart, 2026-12-22 운영진).
import { useSyncExternalStore } from 'react'

type State = { chosen: boolean; on: boolean }
const OFF: State = { chosen: false, on: false }
const VOLUME = 0.55 // 아이폰은 앱에서 음량을 바꿀 수 없어 폰 음량 그대로 나온다

let el: HTMLAudioElement | null = null
let state = OFF
let clip = false
let leaving: ReturnType<typeof setTimeout> | undefined
const subs = new Set<() => void>()

const set = (s: State) => { state = s; subs.forEach(f => f()) }
function sync() {
  if (!el) return
  if (!state.on || clip || document.hidden) { el.pause(); return }
  if (!el.paused) return
  el.play().catch((e: unknown) => {
    // 멈추기와 겹친 것(AbortError)은 실패가 아니다 · 막힌 것이면 단추를 「꺼짐」으로 맞춘다
    if ((e as { name?: string })?.name !== 'AbortError') set({ ...state, on: false })
  })
}

export const recapMusic = {
  /** 화면이 열릴 때 — 곡을 미리 받아 둔다 */
  enter(src: string) {
    clearTimeout(leaving)
    if (el) return
    el = new Audio(src)
    el.loop = true; el.preload = 'auto'; el.volume = VOLUME
    document.addEventListener('visibilitychange', sync)
  },
  leave() {
    clearTimeout(leaving)
    leaving = setTimeout(() => {
      document.removeEventListener('visibilitychange', sync)
      el?.pause(); el?.removeAttribute('src'); el = null; clip = false
      set(OFF)
    }, 400)
  },
  /** 다른 선수로 바꿀 때 — 곡을 처음으로 되감고 소리 고르기부터 다시 */
  restart() { if (el) { el.pause(); el.currentTime = 0 } clip = false; set(OFF) },
  /** 「처음부터 다시」 — 곡도 처음으로(표지 연출이 악기 소리에 맞춰져 있다) */
  rewind() { if (el) el.currentTime = 0 },
  /** 누르는 순간에 부를 것 */
  turn(on: boolean) { set({ chosen: true, on }); sync() },
  /** 지금 곡의 몇 초인가 — 표지 연출을 박자에 맞춘다. 안 나오면 null */
  time(): number | null { return el && state.on && !el.paused ? el.currentTime : null },
  /** 하이라이트 영상이 도는 중인가 */
  clip(playing: boolean) { clip = playing; sync() },
}

export function useRecapMusic(): State {
  return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => state, () => OFF)
}
