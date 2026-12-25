// 리그 하이라이트 피드(리뉴얼 4단계, 2026-10-12) 전용 옵션 — 공용 브라우저(HighlightsBrowser ·
// PlayerHighlightsBrowser)는 파란날개 대회 화면도 쓰므로, 이 옵션을 넘긴 호출부만 모양·동작이 바뀐다.
//
// 피드가 바꾸는 것
//   · 재생기를 위에 고정(PC 왼쪽 sticky) + 아래 줄 「전체화면 · 클립 공유」(YouTube 열기는 2026-12-10 삭제)
//   · 목록은 모바일에서 자체 스크롤 대신 페이지 스크롤(고정된 재생기 아래로 흐른다)
//   · URL 동기화를 history.replaceState 로 — 클립을 넘길 때마다 서버 페이지를 다시 그리지 않고,
//     피드의 필터 파라미터(f·date·player)는 지우지 않고 보존한다.

export type HighlightsFeedOptions = {
  /** 브라우저가 URL 을 다시 쓸 때 그대로 남길 쿼리 키 (피드 필터) */
  preserveParams: string[]
}

/** 재생기 칸 — 모바일은 화면 높이가 넉넉할 때만 고정(가로 모드·작은 창에서 목록이 안 보이는 걸 막는다).
 *  top 은 리그 상단 바(44px) 바로 아래. 배경을 깔아 고정된 재생기 밑으로 목록이 비치지 않게 한다. */
export const FEED_PLAYER_COL =
  'lg:col-span-7 space-y-2 z-[5] -mx-16px px-16px py-2 lg:mx-0 lg:px-0 lg:py-0 ' +
  'lg:sticky lg:top-[60px]'
// (2026-11-28 운영진) 폰에서는 재생기를 고정하지 않는다 — 재생기·스코어·버튼 줄이 화면을 거의 다 차지해
// 아래 목록이 몇 줄밖에 안 보였다. 목록 상자는 화면 높이의 70% 로 넉넉하게.

export const FEED_LIST_COL = 'lg:col-span-5'

/** 목록 — PC(lg↑)만 상자 안에서 넘긴다. 폰은 상자 없이 페이지 스크롤 하나(2026-12-09 운영진 「목록 안 스크롤과 바깥 스크롤이
 *  구분이 안 된다」 — 종전 2026-11-11 의 폰 70dvh 상자는 지난 일). 목록은 10개씩 쪽 번호라 페이지가 길어지지 않는다.
 *  폰에서 목록의 클립을 누르면 재생기로 올라간다(scrollToPlayer). 자동으로 다음 클립이 넘어갈 땐 페이지를 움직이지 않는다. */
export const FEED_LIST_SCROLL =
  'lg:overflow-y-auto lg:overscroll-contain lg:pr-1 [&_[data-clip-idx]]:scroll-mt-0 ' +
  'lg:max-h-[calc(100dvh-140px)]'

/** 목록 상자가 스스로 넘기는가(폰 피드는 아니다 — 그땐 「지금 클립 따라가기」로 페이지를 움직이지 않는다) */
export function scrollsItself(box: HTMLElement | null): box is HTMLElement {
  if (!box || typeof window === 'undefined') return false
  const oy = window.getComputedStyle(box).overflowY
  return oy === 'auto' || oy === 'scroll'
}

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** 페이지를 이 칸의 머리로 — 상단 바(약 56px) 아래에 붙인다 */
export function scrollPageTo(el: HTMLElement | null) {
  if (!el || typeof window === 'undefined') return
  const y = window.scrollY + el.getBoundingClientRect().top - 60
  window.scrollTo({ top: Math.max(0, y), behavior: reduced() ? 'auto' : 'smooth' })
}

/** 폰(lg 아래)에서 목록 클립을 눌렀을 때 — 재생기가 화면 위쪽에 없으면 재생기로 올라간다 */
export function scrollToPlayer(el: HTMLElement | null) {
  if (!el || typeof window === 'undefined') return
  if (window.matchMedia?.('(min-width: 1024px)').matches) return
  const t = el.getBoundingClientRect().top
  if (t >= 40 && t <= 140) return
  scrollPageTo(el)
}

/** 피드 모드의 URL 동기화 — 보존 키는 현재 주소에서 가져오고, 브라우저 자기 키만 덮어쓴다. */
export function replaceFeedUrl(own: URLSearchParams, preserve: string[]) {
  if (typeof window === 'undefined') return
  const cur = new URLSearchParams(window.location.search)
  const next = new URLSearchParams()
  for (const k of preserve) {
    const v = cur.get(k)
    if (v) next.set(k, v)
  }
  own.forEach((v, k) => { if (!preserve.includes(k)) next.set(k, v) })
  const qs = next.toString()
  const url = qs ? `${window.location.pathname}?${qs}` : window.location.pathname
  if (url !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(null, '', url)
  }
}
