// 「누른 자리에서 나오는」 움직임 (2026-12-25 운영진 — 버튼을 누르면 그 영역을 통해 이동하는 느낌)
//   · 선수 카드 = 누른 얼굴이 그대로 카드의 큰 사진으로 커지며 카드가 펼쳐진다. 닫으면 그 얼굴로 돌아간다.
//   · 창(Sheet) = 폰은 아래에서 올라오고 PC 는 살짝 떠오른다(playSheetOpen·playSheetClose — 5차 운영진, 단추에서 나오던 방식은 뺐다).
//   ⚠ 움직이는 값은 transform·opacity 둘뿐이다(같은 날 2차 — 「끊기고 노이즈」 신고). 이 둘은 그래픽 장치가 따로 그려
//     기록을 불러오는 중에도 안 끊긴다. clip-path·blur·크기(width/height)는 매 순간 화면을 다시 그리므로 쓰지 말 것.
//   · 여는 움직임에는 fill 을 남기지 않는다 — transform 이 남으면 안쪽 fixed 요소가 화면이 아니라 카드 기준으로 잡힌다.
//   · 동작 줄이기 기기에서는 아무것도 하지 않는다.

export type PressOrigin = { el: Element; rect: DOMRect; photo: string | null; photoEl: HTMLImageElement | null }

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

/** 카드 전체가 누른 자리로 줄어든 모양. 얼굴끼리 맞출 수 있으면 얼굴 기준 */
function tucked(panel: DOMRect, src: DOMRect, face?: { avatar: DOMRect; from: DOMRect } | null): string {
  if (face) return onto(panel, face.avatar, face.from, clamp(face.from.width / face.avatar.width, 0.12, 1.3))
  return onto(panel, panel, src, clamp(Math.max(src.width / panel.width, src.height / panel.height), 0.25, 0.92))
}

function faceOf(origin: PressOrigin, avatar: HTMLElement | null) {
  const from = origin.photoEl
  if (!avatar || !from?.isConnected) return null
  const r = from.getBoundingClientRect()
  return onScreen(r) ? { avatar: avatar.getBoundingClientRect(), from: r } : null
}

export type Opening = { stop: () => void; done: Promise<unknown> }

/** 누른 자리에서 나온다. 누른 자리가 없거나 동작 줄이기면 null(종전 등장 그대로) */
export function playOpen(panel: HTMLElement, origin: PressOrigin | null, avatar: HTMLElement | null = null): Opening | null {
  if (!origin || !motionOk()) return null
  panel.style.animation = 'none' // 종전 등장(mm-sheet-in)과 겹치면 자리를 잘못 잰다
  const duration = avatar ? 420 : 340
  const release = holdStill()
  const move = panel.animate([{ transform: tucked(panel.getBoundingClientRect(), origin.rect, faceOf(origin, avatar)) }, { transform: HOME }], { duration, easing: EASE })
  const show = panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 80, easing: 'linear' })
  return { stop: () => { move.cancel(); show.cancel() }, done: move.finished.catch(() => null).then(release) }
}

/** 카드·창을 닫는 공통 — to 가 정한 모양으로 가며 뒤 배경도 걷힌다. 돌려주는 함수 = 안 닫혔을 때 원래대로 */
async function leave(root: HTMLElement, panel: HTMLElement, opening: Opening | null, to: (p: DOMRect, seenY: number) => { end: string; ms: number; fade: boolean }): Promise<() => void> {
  if (!motionOk()) return () => {}
  // 나오는 중이거나 손가락으로 끌어내린 채 닫으면 지금 모양에서 이어서 — 자리는 움직임을 걷어 낸 뒤에 재야 맞다
  const seen = getComputedStyle(panel).transform
  opening?.stop()
  const inline = [panel.style.transform, panel.style.transition]
  panel.style.transition = 'none'
  panel.style.transform = 'none'
  const { end, ms, fade } = to(panel.getBoundingClientRect(), seen === 'none' ? 0 : new DOMMatrix(seen).m42)
  const opts = { duration: ms, fill: 'forwards' as const }
  const release = holdStill()
  const anims = [panel.animate([{ transform: seen === 'none' ? HOME : seen }, { transform: end }], { ...opts, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' })]
  if (fade) anims.push(panel.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], opts))
  ;[panel.style.transform, panel.style.transition] = inline
  if (root.firstElementChild) anims.push(root.firstElementChild.animate([{ opacity: 0 }], opts))
  // 창이 뒤로 숨어 움직임이 멈춰도 닫히기는 해야 한다
  await Promise.race([Promise.all(anims.map(a => a.finished.catch(() => null))), new Promise(r => setTimeout(r, 400))])
  release()
  return () => anims.forEach(a => a.cancel())
}

/** 선수 카드 닫기 — 누른 자리가 아직 보이면 그 자리로, 아니면 아래로 살짝 내려가며 사라진다 */
export function playClose(root: HTMLElement, panel: HTMLElement, origin: PressOrigin | null, opening: Opening | null, avatar: HTMLElement | null = null) {
  return leave(root, panel, opening, (p, seenY) => {
    const src = origin?.el.isConnected ? origin.el.getBoundingClientRect() : null
    if (!origin || !src || !onScreen(src)) return { end: `translate(0px, ${seenY + 28}px) scale(1)`, ms: 160, fade: true }
    const a = avatar?.getBoundingClientRect()
    return { end: tucked(p, src, a && a.bottom > p.top + 60 && a.top < p.bottom ? faceOf(origin, avatar) : null), ms: 250, fade: true }
  })
}

/** 창(Sheet) — 폰은 화면 아래에서 올라오고(640 미만), PC 는 살짝 아래에서 떠오른다 */
const fromBottom = () => window.innerWidth < 640
export function playSheetOpen(panel: HTMLElement): Opening | null {
  if (!motionOk()) return null
  panel.style.animation = 'none'
  const phone = fromBottom()
  const release = holdStill()
  const h = panel.getBoundingClientRect().height
  const move = panel.animate([{ transform: `translate(0px, ${phone ? h : 24}px) scale(1)` }, { transform: HOME }], { duration: 300, easing: EASE })
  const show = phone ? null : panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'linear' })
  return { stop: () => { move.cancel(); show?.cancel() }, done: move.finished.catch(() => null).then(release) }
}
export function playSheetClose(root: HTMLElement, panel: HTMLElement, opening: Opening | null) {
  return leave(root, panel, opening, p => fromBottom()
    ? { end: `translate(0px, ${p.height}px) scale(1)`, ms: 240, fade: false }
    : { end: 'translate(0px, 24px) scale(1)', ms: 200, fade: true })
}
