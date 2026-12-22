'use client'
// 표지 — 내 얼굴이 연필로 그려진 뒤 프로필 사진이 된다 (2026-12-22 운영진 · 음악에 맞춘 여는 장면)
//   · 그림 두 벌 = public/recap/sketch/<선수 id>.webp(연필 선화, 사진과 같은 자리) + .json(선을 긋는 순서).
//     만드는 법 = scripts/recap-sketch.py. 그림이 없는 선수는 사진이 바로 나온다.
//   · 획을 따라 선화가 드러난다. 시각은 노래의 시계를 따르고, 「2026」은 7.42초 큰북에 맞춰 박힌다.
//   · 연필이 먼저 조용히 움직이고 1초 뒤 노래가 들어온다(곡 파일 앞에 무음 1초 · 같은 날 운영진 「1초쯤 늦어도」).
import { createContext, useEffect, useRef } from 'react'
import { recapMusic } from '@/lib/recap/music'

/** draw = 그리는 중(흰 종이) · burst = 사진으로 바뀌고 연도가 박히는 중 · done = 다 끝난 모양 */
export type Intro = 'draw' | 'burst' | 'done'
export const IntroCtx = createContext<Intro>('done')

export const DRAW_FROM = 0.35, DRAW_TO = 6.4, PHOTO_AT = 6.48, SLAM_AT = 7.42
const W = 640, H = 800
const base = (id: string) => `/recap/sketch/${id}`

type Lines = { g: number[]; s: number[][] }
type Art = { img: HTMLImageElement; lines: Lines }
const cache = new Map<string, Promise<Art | null>>()
/** 선화 받아 두기 — 소리를 고르는 동안 미리 부른다. 없거나 못 받으면 null */
export function loadSketch(id: string): Promise<Art | null> {
  let p = cache.get(id)
  if (!p) {
    p = Promise.all([
      new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = `${base(id)}.webp` }),
      fetch(`${base(id)}.json`).then(r => (r.ok ? r.json() as Promise<Lines | number[][]> : Promise.reject(new Error('none')))),
    ]).then(([img, j]) => ({ img, lines: Array.isArray(j) ? { g: [j.length], s: j } : j }), () => null)
    cache.set(id, p)
  }
  return p
}

/** 얼굴 부분마다 그리는 때(초, DRAW_FROM 부터) — 얼굴선 · 목과 유니폼 · 머리 · 눈썹 둘 · 눈 둘 · 코 · 입.
 *  눈코입은 한 부분이 끝나야 다음으로 넘어간다(2026-12-22 운영진 「한 번에 그려지지 않게」). pens = 같이 긋는 연필 수 */
const PARTS = [
  { from: 0, to: 1.5, pens: 1.2 }, { from: 1.35, to: 2.05, pens: 3 }, { from: 1.9, to: 2.95, pens: 3 },
  { from: 2.95, to: 3.25, pens: 1.5 }, { from: 3.25, to: 3.55, pens: 1.5 },
  { from: 3.6, to: 4.15, pens: 1.3 }, { from: 4.2, to: 4.75, pens: 1.3 },
  { from: 4.8, to: 5.25, pens: 1.3 }, { from: 5.3, to: 5.8, pens: 1.3 },
]
/** 첫 부분은 천천히 시작해 빨라진다 — 1 이면 고르게 */
const EASE_IN = 1.7
/** 획마다 시작 · 끝 시각(0~1). 짧은 획도 눈에 보이게 길이의 0.75 제곱으로 나눈다 */
function plan({ g, s }: Lines) {
  const all = DRAW_TO - DRAW_FROM, out: { a: number; b: number; len: number }[] = []
  let i = 0
  g.forEach((n, k) => {
    const part = g.length === PARTS.length ? PARTS[k] : { from: 0, to: 5.8, pens: 3 }
    const cost = s.slice(i, i += n).map(q => { let len = 0; for (let j = 2; j < q.length; j += 2) len += Math.hypot(q[j] - q[j - 2], q[j + 1] - q[j - 1]); return { len, c: Math.pow(len, 0.75) + 3 } })
    const total = cost.reduce((t, x) => t + x.c, 0) || 1
    const when = (u: number) => (part.from + (part.to - part.from) * (k ? u : Math.pow(u, 1 / EASE_IN))) / all
    let at = 0
    for (const { len, c } of cost) { out.push({ a: when(at / total), b: when(Math.min(1, (at + c * part.pens) / total)) + 0.003, len }); at += c }
  })
  return out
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
      const { img, lines } = art, strokes = lines.s, times = plan(lines), done = strokes.map(() => 0)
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
        if (p > 0.95) { c.globalAlpha = Math.min(1, (p - 0.95) * 20); c.fillRect(0, 0, el.width, el.height); c.globalAlpha = 1 }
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
