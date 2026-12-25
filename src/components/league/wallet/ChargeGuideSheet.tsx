'use client'
// 포인트 부족 → 충전 안내 창 (2026-12-08 운영진 — 포인트가 모자라면 참가·구매를 막고 바로 이 창을 띄운다.
//   운영진이 따로 연락하던 번거로움을 없앤다).
//   최소 입금액 · 계좌번호 복사 · 「본인 이름 입금 = 1분 안 자동 충전」을 한 창에.
//   쓰는 곳: 홈 참가신청 「참」(비정규) · 월렛 「티켓 사기」(정규권·비정규).
//   mode='charge'(2026-12-19 운영진): 프로필 지갑 카드 「충전」 — 모자란 것 없이 그냥 충전할 때. 제목 「충전」 · 맨 위 = 내 잔액.
import Link from 'next/link'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import { Copy, ChevronRight } from 'lucide-react'
import Sheet from '@/components/league/ui/Sheet'

export type ChargeGuide = {
  /** 무엇에 쓰려는지 — 「비정규 참가 1회」·「12월 정규권」 */
  purpose: string
  price: number
  balance: number
  bank: string | null
  auto_charge: boolean
  bonus_min?: number | null
  bonus_pct?: number
}

const won = (n: number) => `${n.toLocaleString()}원`

export default function ChargeGuideSheet({ guide, onClose, walletHref, onOtherName, mode = 'need' }: {
  guide: ChargeGuide | null
  /** need = 포인트 부족(기본) · charge = 그냥 충전(프로필 지갑 카드) */
  mode?: 'need' | 'charge'
  onClose: () => void
  /** 월렛 화면 주소 — 다른 이름으로 입금했을 때 충전 요청을 보내는 곳(월렛 안에서 열면 onOtherName) */
  walletHref?: string
  onOtherName?: () => void
}) {
  const g = guide
  const need = g ? Math.max(0, g.price - g.balance) : 0
  const bonusMin = g?.bonus_min ?? 0
  const bonusPct = g?.bonus_pct ?? 0
  const copyBank = () => {
    if (!g?.bank) return
    track('wallet_click', { what: 'guide_copy_bank' })
    const digits = g.bank.match(/[\d-]{8,}/)?.[0] ?? g.bank
    navigator.clipboard?.writeText(digits).then(() => toast.success('계좌번호 복사'), () => toast.error('복사하지 못했어요'))
  }
  return (
    <Sheet open={!!g} onClose={onClose} title={mode === 'charge' ? '충전' : '포인트 부족'} width="md">
      {g && (
        <div className="space-y-16px break-keep">
          <div className="px-16px py-16px text-center" style={{ background: 'var(--mm-yellow-soft)', border: '1px solid var(--mm-yellow-strong)', borderRadius: 'var(--mm-radius-card)' }}>
            {mode === 'charge' ? (
              <>
                <div className="text-sm font-bold" style={{ color: 'var(--mm-ink-soft)' }}>내 잔액</div>
                <div className="text-3xl font-black tabular-nums mt-4px whitespace-nowrap" style={{ color: g.balance < 0 ? 'var(--mm-live-bg)' : 'var(--mm-ink)' }}>{g.balance.toLocaleString()}P</div>
                <div className="text-sm mt-8px" style={{ color: 'var(--mm-ink-soft)' }}>아래 계좌로 입금하면 충전</div>
              </>
            ) : (
              <>
                <div className="text-sm font-bold" style={{ color: 'var(--mm-ink-soft)' }}>최소 입금액</div>
                <div className="text-3xl font-black tabular-nums mt-4px whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>{won(need)}</div>
                <div className="text-sm mt-8px" style={{ color: 'var(--mm-ink-soft)' }}>
                  <span className="whitespace-nowrap">{g.purpose} {g.price.toLocaleString()}P</span>
                  {' · '}
                  <span className="whitespace-nowrap">내 잔액 {g.balance.toLocaleString()}P</span>
                </div>
              </>
            )}
          </div>

          {g.bank && (
            <div className="flex items-center justify-between gap-8px pl-16px pr-4px py-4px" style={{ background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-ctl)' }}>
              <span className="font-bold text-sm min-w-0" style={{ color: 'var(--mm-ink)' }}>{g.bank}</span>
              <button type="button" onClick={copyBank} className="mm-press shrink-0 inline-flex items-center gap-1 min-h-11 px-2 text-sm font-bold whitespace-nowrap" style={{ color: 'var(--mm-ink)' }}>
                <Copy size={16} aria-hidden />계좌번호 복사
              </button>
            </div>
          )}

          <ul className="text-sm space-y-4px" style={{ color: 'var(--mm-ink)' }}>
            {g.auto_charge ? (
              <>
                <li>본인 이름 입금 시 1분 안 자동 충전.</li>
                <li className="font-bold" style={{ color: 'var(--mm-live-bg)' }}>다른 이름 입금은 자동 충전 안 됨.</li>
              </>
            ) : <li>입금 후 월렛에서 충전 요청.</li>}
            {bonusMin > 0 && bonusPct > 0 && (mode === 'charge' || need < bonusMin) && (
              <li>{won(bonusMin)} 이상 입금 시 {bonusPct}% 보너스.</li>
            )}
            {mode !== 'charge' && <li>충전 뒤 다시 누르면 완료.</li>}
          </ul>

          {onOtherName ? (
            <button type="button" onClick={onOtherName} className="mm-press w-full min-h-11 text-sm font-bold underline underline-offset-2" style={{ color: 'var(--mm-ink-soft)' }}>
              {g.auto_charge ? '다른 이름으로 입금했어요' : '충전 요청 보내기'}
            </button>
          ) : walletHref ? (
            <Link href={walletHref} onClick={() => track('wallet_click', { what: 'guide_to_wallet' })}
              className="mm-press flex items-center justify-center gap-0.5 w-full min-h-11 text-sm font-bold" style={{ color: 'var(--mm-ink-soft)' }}>
              {g.auto_charge ? '다른 이름 입금 · 월렛에서 충전 요청' : '월렛에서 충전 요청'}<ChevronRight size={16} aria-hidden />
            </Link>
          ) : null}
        </div>
      )}
    </Sheet>
  )
}
