'use client'
// 앱 확인 모달 — 브라우저 기본 confirm() 대체.
//
// 왜: 카카오톡 인앱 브라우저·iOS 사파리에서 네이티브 confirm() 은 여러 줄 본문이 잘리고
// 버튼이 44px 미만이라 드래프트 당일 감독관이 잘못 누르기 쉽다. 본문을 줄 단위로 받아
// 그대로 보여주고, 확인/취소 버튼을 터치 타깃 규격으로 낸다.

import { useId, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import Sheet from '@/components/league/ui/Sheet'

export interface ConfirmModalProps {
  open: boolean
  title: string
  /** 본문 — 줄 단위. 빈 문자열은 문단 간격으로 쓰인다. */
  lines?: string[]
  /** 줄 글 대신 그릴 내용(사진·칩 등) */
  children?: ReactNode
  /** 되돌릴 수 없는 액션이면 true — 경고 아이콘 + negative 색 */
  danger?: boolean
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
}

export default function ConfirmModal({
  open,
  title,
  lines = [],
  children,
  danger = false,
  confirmLabel = '확인',
  cancelLabel = '취소',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  // Esc·배경 클릭·스크롤 잠금·포커스 복귀·safe-area 는 Sheet 가 맡는다(리뉴얼 1단계, 2026-10-12).
  // 모바일에선 아래에서 올라오는 시트라 확인/취소 버튼이 엄지 닿는 곳에 놓인다.
  const titleId = useId()

  return (
    <Sheet
      open={open}
      onClose={onCancel}
      labelledBy={titleId}
      zIndex={90}
      borderColor={danger ? 'var(--mm-negative)' : undefined}
    >
      <h3
        id={titleId}
        className={`text-lg sm:text-xl font-black mb-16px flex items-center gap-8px ${danger ? 'text-[var(--mm-negative)]' : 'text-[var(--mm-ink)]'}`}
      >
        {danger && <AlertTriangle size={20} className="shrink-0" aria-hidden />}
        <span className="min-w-0 break-keep">{title}</span>
      </h3>
      {children}
      {lines.length > 0 && (
        <div className="space-y-8px">
          {lines.map((line, i) =>
            line.trim() === ''
              ? <div key={i} className="h-2" aria-hidden />
              : <p key={i} className="text-sm sm:text-base text-[var(--mm-ink-soft)] leading-relaxed break-keep">{line}</p>,
          )}
        </div>
      )}
      <div className="flex gap-16px mt-24px">
        <Button
          onClick={onCancel}
          variant="outline"
          className="flex-1 min-h-11 h-12 text-base font-bold bg-[var(--mm-panel-alt)] border-[var(--mm-rule)] text-[var(--mm-ink)] hover:opacity-90 cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mm-rule)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)]"
        >
          {cancelLabel}
        </Button>
        <Button
          autoFocus
          onClick={onConfirm}
          className={`flex-1 min-h-11 h-12 text-base font-black cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--mm-ground)] ${
            danger
              ? 'bg-[var(--mm-negative)] text-[var(--mm-panel)] hover:opacity-90 focus-visible:ring-[var(--mm-negative)]'
              : 'bg-[var(--mm-yellow)] text-[var(--mm-black)] hover:opacity-90 focus-visible:ring-[var(--mm-yellow-strong)]'
          }`}
        >
          {confirmLabel}
        </Button>
      </div>
    </Sheet>
  )
}
