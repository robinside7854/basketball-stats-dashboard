'use client'
// 리그 홈 · 서브 페이지 공통 섹션 카드
// - variant='stack' / 'standalone': 둘 다 var(--mm-radius-card) 라디우스의 독립 카드
//   (2026-08 캐주얼 전환 전에는 stack 이 radius 0 + borderTop 0 로 이어 붙는 방식이었음.
//   상위 래퍼가 그 flush 가정에 기대고 있으면 별도로 간격/래퍼를 손봐야 함 — HomeSectionTabs 참고)
// - emphasized=true: 상단 3px 옐로우-soft 라인 (옐로우 실색상 대체)
import type { ReactNode } from 'react'

interface Props {
  variant?: 'stack' | 'standalone'
  emphasized?: boolean
  ariaLabel?: string
  className?: string
  background?: string  // CSS color; default var(--mm-panel)
  /** 'none': 사용처가 헤더/표/탭처럼 edge-to-edge 구획을 직접 그린다(자체 padding+divider 보유).
   *  'base'(기본): 단일 콘텐츠 영역 — 카드가 패딩을 준다. (가독성 업그레이드 ⑥, 2026-09-19) */
  pad?: 'none' | 'base'
  children: ReactNode
}

export default function SectionCard({
  variant = 'stack',
  emphasized = false,
  ariaLabel,
  className = '',
  background = 'var(--mm-panel)',
  pad = 'base',
  children,
}: Props) {
  const padClass = pad === 'base' ? 'px-16px py-16px lg:px-24px lg:py-24px' : ''
  // 캐주얼 전환(2026-08) — stack/standalone 모두 개별 카드로 라디우스 부여.
  // emphasized 상단 3px 옐로우-soft 라인은 variant 와 무관하게 항상 적용.
  // DESIGN.md: 1px rule 테두리는 유지한 채 3px 라인을 "위에 얹는다" — rule 을 대체하면
  // 라이트에서 yellow-soft(대비 ~1.03~1.10)가 일반 rule(대비 1.22)보다 옅어 강조 카드가
  // 오히려 덜 보이는 역전이 생긴다 (2026-08-07 리뷰 수정). inset box-shadow 로 rule 위에 얹어
  // border-radius 클리핑을 그대로 따르게 한다.
  return (
    <section
      aria-label={ariaLabel}
      className={`mm-brand ${padClass} ${className}`}
      style={{
        background,
        border: '1px solid var(--mm-rule)',
        borderRadius: 'var(--mm-radius-card)',
        // 바탕보다 한 겹 위에 있다는 것을 아주 옅은 그림자 + 윗변 빛으로 (Taste 리디자인 2026-10-16)
        boxShadow: emphasized
          ? 'inset 0 3px 0 var(--mm-yellow-soft), var(--mm-shadow-sm)'
          : 'var(--mm-edge-light), var(--mm-shadow-sm)',
        overflow: 'hidden',
      }}
    >
      {children}
    </section>
  )
}
