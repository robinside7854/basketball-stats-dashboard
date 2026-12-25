// 「누른 자리에서 나오는」 움직임 (2026-12-25 운영진 — 버튼을 누르면 그 영역을 통해 이동하는 느낌)
//   · 선수 카드 = 누른 이름·얼굴이 살짝 들리고 → 카드 자리로 옮겨 가 → 아래로 펼쳐진다. 닫으면 그 자리로 접힌다.
//   · 브라우저 기본 기능(Web Animations)만 쓴다. fill 을 남기지 않는다 — transform·clip-path 가 남으면
//     안쪽 fixed 요소가 화면이 아니라 카드 기준으로 잡힌다(닫을 때만 forwards, 곧바로 사라지므로 괜찮다).
//   · 동작 줄이기 기기에서는 아무것도 하지 않는다.

export type PressOrigin = { el: Element; rect: DOMRect; photo: string | null; photoEl: HTMLImageElement | null }

const PRESS_SEL = 'button,a[href],[role="button"],tr,li'
const OUT = 'cubic-bezier(0.22, 1, 0.36, 1)'
const INOUT = 'cubic-bezier(0.4, 0, 0.2, 1)'

export function motionOk(): boolean {
  return typeof window !== 'undefined'
    && typeof Element.prototype.animate === 'function'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function onScreen(r: DOMRect): boolean {
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth
}

/** 지금 처리 중인 클릭·키 입력의 자리. 사람이 누른 게 아니면 null */
export function currentPressOrigin(): PressOrigin | null {
  if (typeof window === 'undefined') return null
  const target = window.event?.target
  if (!(target instanceof Element)) return null
  const el = target.closest(PRESS_SEL) ?? target
  const rect = el.getBoundingClientRect()
  if (!onScreen(rect)) return null
  // 얼굴은 누른 칸 안, 없으면 같은 줄에서 찾는다 — 딱 한 장일 때만(여럿이면 누구 얼굴인지 모른다)
  const row = el.closest('tr,li')
  const photoEl = [el, row].map(box => {
    const imgs = box ? Array.from(box.querySelectorAll('img')) : []
    return imgs.length === 1 && imgs[0].naturalWidth > 0 && onScreen(imgs[0].getBoundingClientRect()) ? imgs[0] : null
  }).find(Boolean) ?? null
  return { el, rect, photo: photoEl ? photoEl.currentSrc || photoEl.src : null, photoEl }
}

/** 카드 안에서 누른 자리와 같은 크기의 창(clip) + 그 창을 누른 자리로 옮기는 이동값 */
function fold(panel: DOMRect, avatar: DOMRect, src: DOMRect) {
  const w = Math.min(src.width, panel.width)
  const h = Math.min(src.height, panel.height)
  const left = Math.max(0, Math.min(avatar.left + avatar.width / 2 - panel.left - w / 2, panel.width - w))
  const top = Math.max(0, Math.min(avatar.top + avatar.height / 2 - panel.top - h / 2, panel.height - h))
  const dx = src.left + src.width / 2 - (panel.left + left + w / 2)
  const dy = src.top + src.height / 2 - (panel.top + top + h / 2)
  return { dx, dy, clip: `inset(${top}px ${panel.width - left - w}px ${panel.height - top - h}px ${left}px round 12px)` }
}

/** 얼굴 사진 한 장을 화면 맨 위에 띄운다 — 자리는 카드 사진 칸, 시작 모양은 누른 얼굴 */
function photoGhost(photo: string, from: HTMLImageElement, avatar: DOMRect) {
  const r = from.getBoundingClientRect()
  const s = r.width / avatar.width
  const cut = Math.max(0, 100 - (r.height / s / avatar.height) * 100)
  const round = [from, from.parentElement].some(e => {
    const v = e ? parseFloat(getComputedStyle(e).borderTopLeftRadius) : 0
    return v >= r.width / 3 || (!!e && getComputedStyle(e).borderTopLeftRadius === '50%')
  })
  const img = document.createElement('img')
  img.src = photo
  img.alt = ''
  img.setAttribute('aria-hidden', 'true')
  img.setAttribute('data-mm-ghost', '')
  Object.assign(img.style, {
    position: 'fixed', left: `${avatar.left}px`, top: `${avatar.top}px`, width: `${avatar.width}px`, height: `${avatar.height}px`,
    objectFit: 'cover', objectPosition: 'top', transformOrigin: '0 0', zIndex: '120', pointerEvents: 'none', maxWidth: 'none',
  })
  const at = (lift: number, grow: number) => ({
    transform: `translate(${r.left - avatar.left - (r.width * (grow - 1)) / 2}px, ${r.top - avatar.top - lift}px) scale(${s * grow})`,
    clipPath: `inset(0px 0px ${cut}% 0px round ${round ? avatar.width / 2 : 8 / s}px)`,
  })
  return { img, start: at(0, 1), lifted: at(10, 1.12), end: { transform: 'none', clipPath: 'inset(0px 0px 0% 0px round 0px)' } }
}

type CardParts = { panel: HTMLElement; hero: HTMLElement; avatar: HTMLElement; origin: PressOrigin }

/** 꺼내 펼치기. 돌려주는 함수 = 중간에 그만둘 때 정리 */
export function playCardOpen({ panel, hero, avatar, origin }: CardParts): () => void {
  if (!motionOk()) return () => {}
  const p = panel.getBoundingClientRect()
  const a = avatar.getBoundingClientRect()
  const f = fold(p, a, origin.rect)
  const heroCut = Math.max(0, p.bottom - hero.getBoundingClientRect().bottom)
  const LAND = 0.55 // 여기까지 = 카드 자리에 도착(머리만), 그 뒤 = 아래로 펼쳐짐
  const opts = { duration: 460 }
  const anims = [
    panel.animate([
      { transform: `translate(${f.dx}px, ${f.dy}px)`, clipPath: f.clip, easing: OUT },
      { transform: `translate(${f.dx}px, ${f.dy - 10}px)`, clipPath: f.clip, offset: 0.2, easing: INOUT },
      { transform: 'translate(0px, 0px)', clipPath: `inset(0px 0px ${heroCut}px 0px round 12px)`, offset: LAND, easing: OUT },
      { transform: 'translate(0px, 0px)', clipPath: 'inset(0px 0px 0px 0px round 0px)' },
    ], opts),
    ...Array.from(panel.children).map(c => c.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], opts)),
  ]
  let ghost: HTMLImageElement | null = null
  if (origin.photo && origin.photoEl) {
    const g = photoGhost(origin.photo, origin.photoEl, a)
    ghost = g.img
    document.body.appendChild(ghost)
    const move = ghost.animate([
      { ...g.start, easing: OUT }, { ...g.lifted, offset: 0.2, easing: INOUT }, { ...g.end, offset: LAND }, g.end,
    ], opts)
    anims.push(move)
    move.finished.then(() => ghost?.remove(), () => ghost?.remove())
  }
  return () => { anims.forEach(x => x.cancel()); ghost?.remove() }
}

/** 접어 넣기 — 누른 자리가 아직 보이면 그 자리로, 아니면 아래로 살짝 내려가며 사라진다 */
export async function playCardClose(root: HTMLElement, panel: HTMLElement, avatar: HTMLElement | null, origin: PressOrigin | null, stopOpen?: (() => void) | null): Promise<void> {
  if (!motionOk()) return
  // 펼쳐지는 중에 닫으면 지금 모양에서 이어서 접는다 — 자리는 움직임을 걷어 낸 뒤에 재야 맞다
  const seen = getComputedStyle(panel)
  const from = seen.transform === 'none' ? 'translate(0px, 0px)' : seen.transform
  const fromClip = seen.clipPath === 'none' ? 'inset(0px 0px 0px 0px round 0px)' : seen.clipPath
  stopOpen?.()
  const now = getComputedStyle(panel).transform
  const backdrop = root.firstElementChild
  const src = origin?.el.isConnected ? origin.el.getBoundingClientRect() : null
  const anims: Animation[] = []
  let ghost: HTMLImageElement | null = null
  if (origin && avatar && src && onScreen(src)) {
    const p = panel.getBoundingClientRect()
    const a = avatar.getBoundingClientRect()
    const inView = a.bottom > p.top + 60 && a.top < p.bottom
    // 끌어내리던 만큼은 자리 계산에서 뺀다(이동값은 카드 원래 자리 기준)
    const drag = now === 'none' ? 0 : new DOMMatrix(now).m42
    const f = fold(p, inView ? a : p, src)
    const opts = { duration: 260, easing: INOUT, fill: 'forwards' as const }
    anims.push(panel.animate([
      { transform: from, clipPath: fromClip, opacity: 1 },
      { opacity: 1, offset: 0.8 },
      { transform: `translate(${f.dx}px, ${f.dy + drag}px)`, clipPath: f.clip, opacity: 0 },
    ], opts))
    Array.from(panel.children).forEach(c => anims.push(c.animate([{ opacity: 0 }], { duration: 120, fill: 'forwards' })))
    if (origin.photo && origin.photoEl?.isConnected && inView && onScreen(origin.photoEl.getBoundingClientRect())) {
      const g = photoGhost(origin.photo, origin.photoEl, a)
      ghost = g.img
      document.body.appendChild(ghost)
      anims.push(ghost.animate([g.end, g.start], opts))
    }
  } else {
    anims.push(panel.animate([{ transform: from, opacity: 1 }, { transform: `${from} translateY(28px)`, opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' }))
  }
  if (backdrop) anims.push(backdrop.animate([{ opacity: 0 }], { duration: 220, fill: 'forwards' }))
  // 창이 뒤로 숨어 움직임이 멈춰도 닫히기는 해야 한다
  await Promise.race([Promise.all(anims.map(x => x.finished.catch(() => null))), new Promise(r => setTimeout(r, 400))])
  ghost?.remove()
}
