// 가이드 공용 타입 — 어드민 가이드(adminGuide.ts · AdminGuideView)가 쓴다.
//   회원 이용 가이드(/guide)는 2026-12-04 운영진 결정으로 지웠다(「아무도 안 본다」) — 이 파일은 그때 떼어 남긴 공용 부분이다.

/** 누가 하나 — 자동(초록 번개) · 어드민(노랑 손) · 회원(회색 사람). 회원 가이드는 auto 만 표시한다. */
export type Who = 'auto' | 'admin' | 'member'

/** 가이드 화면에서 쓰는 아이콘 이름 — components/league/guide/guideKit.tsx 의 ICONS 와 같은 목록 */
export type IconKey =
  | 'calendar' | 'check' | 'x' | 'users' | 'userPlus' | 'lock' | 'pen' | 'video' | 'ticket' | 'wallet'
  | 'bank' | 'phone' | 'bell' | 'drag' | 'tap' | 'undo' | 'crown' | 'shirt' | 'alert' | 'ok' | 'key'
  | 'shield' | 'receipt' | 'copy' | 'battery' | 'list' | 'swap' | 'zap' | 'coins' | 'refresh' | 'home' | 'gear'
  | 'link' | 'search' | 'card' | 'chart' | 'star' | 'play' | 'expand' | 'clock' | 'gift' | 'idea' | 'user' | 'trophy'

/** 한 문장 — 글만 쓰거나 { t, icon, auto(저절로 되는 일), tip(덧붙이는 말) } */
export type GuideLine = string | { t: string; icon?: IconKey; auto?: boolean; tip?: boolean }
export const lineText = (l: GuideLine): string => (typeof l === 'string' ? l : l.t)

export interface GuideGroup { image?: string; caption?: string; title?: string; lines: GuideLine[] }
export type FaqCategory = '참가신청' | '월렛' | '기록 · 영상' | '계정'
export const FAQ_CATEGORIES: FaqCategory[] = ['참가신청', '월렛', '기록 · 영상', '계정']
/** cat — 회원 가이드는 FAQ_CATEGORIES, 어드민 가이드는 자기 묶음 이름(칩 순서 = 처음 나온 순서) */
export interface GuideFaq { cat: string; q: string; a: string[] }
export interface GuideSection { id: string; icon?: IconKey; title: string; summary: string; groups: GuideGroup[]; faqs?: GuideFaq[] }
