'use client'
// 표지 — 내 얼굴이 연필로 그려진 뒤 프로필 사진이 된다 (2026-12-22 운영진 · 음악에 맞춘 여는 장면)
//   · 그림 두 벌 = public/recap/sketch/<선수 id>.webp(연필 선화, 사진과 같은 자리) + .json(선을 긋는 순서).
//     만드는 법 = scripts/recap-sketch.py. 그림이 없는 선수는 사진이 바로 나온다.
//   · 획을 따라 선화가 드러난다. 시각은 노래의 시계를 따르고, 「2026」은 6.39초 큰북에 맞춰 박힌다.
import { createContext, useEffect, useRef } from 'react'
import { recapMusic } from '@/lib/recap/music'

/** draw = 그리는 중(흰 종이) · burst = 사진으로 바뀌고 연도가 박히는 중 · done = 다 끝난 모양 */
export type Intro = 'draw' | 'burst' | 'done'
export const IntroCtx = createContext<Intro>('done')

export const DRAW_FROM = 0.35, DRAW_TO = 5.4, PHOTO_AT = 5.45, SLAM_AT = 6.39
const W = 640, H = 800
const base = (id: string) => `/recap/sketch/${id}`

type Art = { img: HTMLImageElement; strokes: number[][] }
const cache = new Map<string, Promise<Art | null>>()
/** 선화 받아 두기 — 소리를 고르는 동안 미리 부른다. 없거나 못 받으면 null */
export function loadSketch(id: string): Promise<Art | null> {
  let p = cache.get(id)
  if (!p) {
    p = Promise.all([
      new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = `${base(id)}.webp` }),
      fetch(`${base(id)}.json`).then(r => (r.ok ? r.json() as Promise<number[][]> : Promise.reject(new Error('none')))),
    ]).then(([img, strokes]) => ({ img, strokes }), () => null)
    cache.set(id, p)
  }
  return p
}

/** 획마다 시작 · 끝 시각(0~1). 짧은 획도 눈에 보이게 길이의 0.75 제곱으로 나누고, 연필 세 자루가 겹쳐 긋는다 */
function plan(strokes: number[][]) {
  const cost = strokes.map(s => { let n = 0; for (let i = 2; i < s.length; i += 2) n += Math.hypot(s[i] - s[i - 2], s[i + 1] - s[i - 1]); return { len: n, c: Math.pow(n, 0.75) + 3 } })
  const total = cost.reduce((n, x) => n + x.c, 0), span = total * 0.94
  let at = 0
  return cost.map(({ len, c }) => { const a = at / total, b = Math.min(1, (at + c * 3) / span * 0.94 + 0.004); at += c; return { a: a * 0.95, b, len } })
}

export function Sketch({ id, className, style }: { id: string; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current, c = el?.getContext('2d'); if (!el || !c) return
    let raf = 0, live = true
    const k = Math.min(2, Math.max(1, (window.devicePixelRatio || 1) * el.offsetHeight / H))
    el.width = W * k; el.height = H * k
    const mask = document.createElement('canvas'); mask.width = el.width; mask.height = el.height
    const m = mask.getContext('2d')!
    m.scale(k, k); m.lineCap = m.lineJoin = 'round'; m.lineWidth = 11
    loadSketch(id).then(art => {
      if (!art || !live) return
      const { img, strokes } = art, times = plan(strokes), done = strokes.map(() => 0)
      const frame = () => {
        const p = Math.max(0, Math.min(1, (introTime() - DRAW_FROM) / (DRAW_TO - DRAW_FROM)))
        // 새로 그어진 만큼만 덧그린다 — 폰에서도 가볍게
        strokes.forEach((s, i) => {
          const { a, b, len } = times[i]; if (p <= a || done[i] >= len) return
          const to = p >= b ? len : len * (p - a) / (b - a); if (to <= done[i]) return
          let at = 0; m.beginPath(); let on = false
          for (let j = 2; j < s.length && at < to; j += 2) {
            const dx = s[j] - s[j - 2], dy = s[j + 1] - s[j - 1], l = Math.hypot(dx, dy) || 1
            if (at + l > done[i]) {
              const f = Math.max(0, (done[i] - at) / l), t = Math.min(1, (to - at) / l)
              if (!on) { m.moveTo(s[j - 2] + dx * f, s[j - 1] + dy * f); on = true }
              m.lineTo(s[j - 2] + dx * t, s[j - 1] + dy * t)
            }
            at += l
          }
          m.stroke(); done[i] = to
        })
        c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, el.width, el.height)
        c.drawImage(mask, 0, 0)
        // 끝에서는 획이 지나지 않은 옅은 선까지 스며든다
        if (p > 0.9) { c.globalAlpha = (p - 0.9) * 10; c.fillRect(0, 0, el.width, el.height); c.globalAlpha = 1 }
        c.globalCompositeOperation = 'source-in'; c.drawImage(img, 0, 0, el.width, el.height)
        if (p < 1) raf = requestAnimationFrame(frame)
      }
      frame()
    })
    return () => { live = false; cancelAnimationFrame(raf) }
  }, [id])
  return <canvas ref={ref} aria-hidden className={className} style={style} />
}

// 여는 장면의 시계 — 노래가 막 시작했으면 노래의 시각을 따르고, 소리를 껐으면 그냥 흐르는 시간이다
let zero = 0
export const startIntro = () => { zero = performance.now() }
export function introTime(): number {
  const now = performance.now(), song = recapMusic.time()
  // 폰은 곡이 조금 늦게 나오기도 한다 — 처음 1.5초 안에서만 맞춘다(되풀이 · 다시 보기 때는 맞추지 않는다)
  if (song != null && song > 0 && song < 1.5 && now - zero < 2500) zero = now - song * 1000
  return (now - zero) / 1000
}
