// 「누른 자리에서 나오는」 움직임 (2026-12-25 운영진 — 버튼을 누르면 그 영역을 통해 이동하는 느낌)
//   · 선수 카드 = 누른 얼굴이 그대로 카드의 큰 사진으로 커지며 카드가 펼쳐진다. 닫으면 그 얼굴로 돌아간다.
//   · 창(Sheet) = 누른 단추에서 나와 단추로 들어간다.
//   ⚠ 움직이는 값은 transform·opacity 둘뿐이다(같은 날 2차 — 「끊기고 노이즈」 신고). 이 둘은 그래픽 장치가 따로 그려
//     기록을 불러오는 중에도 안 끊긴다. clip-path·blur·크기(width/height)는 매 순간 화면을 다시 그리므로 쓰지 말 것.
//   · 여는 움직임에는 fill 을 남기지 않는다 — transform 이 남으면 안쪽 fixed 요소가 화면이 아니라 카드 기준으로 잡힌다.
//   · 동작 줄이기 기기에서는 아무것도 하지 않는다.

export type SheetOrigin = { el: Element; rect: DOMRect }
export type PressOrigin = SheetOrigin & { photo: string | null; photoEl: HTMLImageElement | null }

const PRESS_SEL = 'button,a[href],[role="button"],tr,li'
/** 천천히 출발해 부드럽게 멎는다 */
export const EASE = 'cubic-bezier(0.3, 0.1, 0.1, 1)'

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

// 창은 누른 뒤 조금 있다 그려진다(상태 변경·서버 응답 뒤) → 마지막으로 누른 단추를 적어 두고 1.5초 안이면 그 자리로 본다.
const PRESS_FRESH_MS = 1500
let lastPress: (SheetOrigin & { at: number }) | null = null
if (typeof window !== 'undefined') {
  window.addEventListener('click', e => {
    const el = e.target instanceof Element ? e.target.closest(PRESS_SEL) : null
    lastPress = el ? { el, rect: el.getBoundingClientRect(), at: performance.now() } : null
  }, true)
}
export function recentPress(): SheetOrigin | null {
  return lastPress && performance.now() - lastPress.at < PRESS_FRESH_MS && onScreen(lastPress.rect) ? lastPress : null
}

// 움직이는 동안 「불러오는 중」 반짝임을 멈춘다(html.mm-moving) — 여럿이 겹쳐 움직여도 마지막 하나가 끝나야 풀린다
let moving = 0
export function holdStill(): () => void {
  moving++
  document.documentElement.classList.add('mm-moving')
  let held = true
  return () => {
    if (!held) return
    held = false
    if (--moving === 0) document.documentElement.classList.remove('mm-moving')
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))

/** box 를 줄여 그 안의 part 가 src 위에 겹치게 하는 transform (기준점 = box 가운데) */
function onto(box: DOMRect, part: DOMRect, src: DOMRect, scale: number): string {
  const cx = box.left + box.width / 2, cy = box.top + box.height / 2
  const px = part.left + part.width / 2, py = part.top + part.height / 2
  const dx = src.left + src.width / 2 - cx - (px - cx) * scale
  const dy = src.top + src.height / 2 - cy - (py - cy) * scale
  return `translate(${dx}px, ${dy}px) scale(${scale})`
}

const HOME = 'translate(0px, 0px) scale(1)'

/** 창 전체가 누른 자리로 줄어든 모양. 얼굴끼리 맞출 수 있으면 얼굴 기준 */
function tucked(panel: DOMRect, src: DOMRect, face?: { avatar: DOMRect; from: DOMRect } | null): string {
  if (face) return onto(panel, face.avatar, face.from, clamp(face.from.width / face.avatar.width, 0.12, 1.3))
  return onto(panel, panel, src, clamp(Math.max(src.width / panel.width, src.height / panel.height), 0.25, 0.92))
}

function faceOf(origin: SheetOrigin, avatar: HTMLElement | null) {
  const from = (origin as PressOrigin).photoEl
  if (!avatar || !from?.isConnected) return null
  const r = from.getBoundingClientRect()
  return onScreen(r) ? { avatar: avatar.getBoundingClientRect(), from: r } : null
}

export type Opening = { stop: () => void; done: Promise<unknown> }

/** 누른 자리에서 나온다. 누른 자리가 없거나 동작 줄이기면 null(종전 등장 그대로) */
export function playOpen(panel: HTMLElement, origin: SheetOrigin | null, avatar: HTMLElement | null = null): Opening | null {
  if (!origin || !motionOk()) return null
  panel.style.animation = 'none' // 종전 등장(mm-sheet-in)과 겹치면 자리를 잘못 잰다
  const duration = avatar ? 420 : 340
  const release = holdStill()
  const move = panel.animate([{ transform: tucked(panel.getBoundingClientRect(), origin.rect, faceOf(origin, avatar)) }, { transform: HOME }], { duration, easing: EASE })
  const show = panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 80, easing: 'linear' })
  return { stop: () => { move.cancel(); show.cancel() }, done: move.finished.catch(() => null).then(release) }
}

/** 누른 자리가 아직 보이면 그 자리로, 아니면 아래로 살짝 내려가며 사라진다. 돌려주는 함수 = 창이 안 닫혔을 때 원래대로 */
export async function playClose(root: HTMLElement, panel: HTMLElement, origin: SheetOrigin | null, opening: Opening | null, avatar: HTMLElement | null = null): Promise<() => void> {
  if (!motionOk()) return () => {}
  // 나오는 중이거나 손가락으로 끌어내린 채 닫으면 지금 모양에서 이어서 — 자리는 움직임을 걷어 낸 뒤에 재야 맞다
  const seen = getComputedStyle(panel).transform
  opening?.stop()
  const inline = [panel.style.transform, panel.style.transition]
  panel.style.transition = 'none'
  panel.style.transform = 'none'
  const src = origin?.el.isConnected ? origin.el.getBoundingClientRect() : null
  const p = panel.getBoundingClientRect()
  let end = `translate(0px, ${(seen === 'none' ? 0 : new DOMMatrix(seen).m42) + 28}px) scale(1)`
  let ms = 160
  if (origin && src && onScreen(src)) {
    const a = avatar?.getBoundingClientRect()
    end = tucked(p, src, a && a.bottom > p.top + 60 && a.top < p.bottom ? faceOf(origin, avatar) : null)
    ms = 250
  }
  const opts = { duration: ms, fill: 'forwards' as const }
  const release = holdStill()
  const anims = [
    panel.animate([{ transform: seen === 'none' ? HOME : seen }, { transform: end }], { ...opts, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' }),
    panel.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], opts),
  ]
  ;[panel.style.transform, panel.style.transition] = inline
  if (root.firstElementChild) anims.push(root.firstElementChild.animate([{ opacity: 0 }], opts))
  // 창이 뒤로 숨어 움직임이 멈춰도 닫히기는 해야 한다
  await Promise.race([Promise.all(anims.map(a => a.finished.catch(() => null))), new Promise(r => setTimeout(r, 400))])
  release()
  return () => anims.forEach(a => a.cancel())
}
