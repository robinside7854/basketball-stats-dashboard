'use client'
// 머리 줄 종 아이콘 — 회원 알림함 + 폰 알림 켜기 (2026-12-08 운영진, 마이그레이션 151)
//   · 안 읽은 알림 수를 빨간 숫자로. 누르면 알림함 창(열면 모두 읽음).
//   · 폰 알림은 회원 기본값이 「켬」이다. 다만 브라우저는 사람이 직접 누른 뒤에만 허락을 물을 수 있어서,
//     아직 허락 전이면 화면 아래에 「폰 알림 켜기」 카드를 한 번 띄운다(「나중에」 누르면 이 기기에서 다시 안 뜸).
//   · 아이폰은 홈 화면에 추가한 앱에서만 받을 수 있다(애플 규정) — 그 안내를 보인다.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { toast } from 'sonner'
import { track } from '@vercel/analytics'
import { Bell, BellOff, Copy } from 'lucide-react'
import Sheet from '@/components/league/ui/Sheet'

type Notice = { id: string; kind: string; title: string; body: string | null; link: string | null; sent_by_label: string | null; created_at: string; read_at: string | null }
type Res = { items: Notice[]; unread: number; push_on: boolean; vapid_key: string | null; unavailable?: boolean }
type PushState = 'loading' | 'unsupported' | 'ios_install' | 'denied' | 'ask' | 'on' | 'off'

const PROMPT_KEY = 'mm_push_prompt_later'

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function pushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}
function isIosBrowser() {
  if (typeof navigator === 'undefined') return false
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  return ios && !standalone
}

function when(iso: string) {
  const d = new Date(iso)
  return d.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
}

export default function NoticeBell({ leagueId }: { leagueId: string }) {
  // 드래프트 화면에서는 「폰 알림 켜기」 카드를 띄우지 않는다(2026-12-12 — 추첨 단추·채팅 입력칸을 덮었다)
  const onDraftScreen = /\/draft(\/|$)/.test(usePathname() ?? '')
  const api = `/api/leagues/${leagueId}/notices`
  const [data, setData] = useState<Res | null>(null)
  const [open, setOpen] = useState(false)
  const [push, setPush] = useState<PushState>('loading')
  const [prompt, setPrompt] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const r = await fetch(api, { cache: 'no-store' }).catch(() => null)
    if (r?.ok) setData(await r.json())
  }, [api])
  useEffect(() => {
    void load()
    const onVis = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [load])

  const subscribe = useCallback(async (key: string) => {
    const reg = await navigator.serviceWorker.ready
    const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) })
    await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'subscribe', subscription: sub.toJSON() }) })
  }, [api])

  // 폰 알림 상태 판정 + 이미 허락한 기기는 말없이 구독을 맞춘다(기본 켬)
  useEffect(() => {
    if (!data) return
    if (!data.vapid_key || data.unavailable) { setPush('unsupported'); return }
    if (!pushSupported()) { setPush(isIosBrowser() ? 'ios_install' : 'unsupported'); return }
    if (!data.push_on) { setPush('off'); return }
    const perm = Notification.permission
    if (perm === 'denied') { setPush('denied'); return }
    if (perm === 'granted') {
      setPush('on')
      subscribe(data.vapid_key).catch(() => {})
      return
    }
    setPush('ask')
    let later = false
    try { later = localStorage.getItem(PROMPT_KEY) === '1' } catch { /* 저장소 막힘 */ }
    if (!later) setPrompt(true)
  }, [data, subscribe])

  async function turnOn() {
    if (!data?.vapid_key) return
    setBusy(true)
    try {
      if (!data.push_on) await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'push_pref', on: true }) })
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') { setPush(perm === 'denied' ? 'denied' : 'ask'); toast.error('알림 허락이 필요해요'); return }
      await subscribe(data.vapid_key)
      track('notice_click', { what: 'push_on' })
      setPush('on'); setPrompt(false)
      setData(d => d ? { ...d, push_on: true } : d)
      toast.success('폰 알림 켜짐')
    } catch {
      toast.error('알림을 켜지 못했어요')
    } finally { setBusy(false) }
  }
  async function turnOff() {
    setBusy(true)
    try {
      await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'push_pref', on: false }) })
      if (pushSupported()) {
        const reg = await navigator.serviceWorker.getRegistration()
        const sub = await reg?.pushManager.getSubscription()
        if (sub) {
          await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'unsubscribe', endpoint: sub.endpoint }) })
          await sub.unsubscribe().catch(() => false)
        }
      }
      track('notice_click', { what: 'push_off' })
      setPush('off')
      setData(d => d ? { ...d, push_on: false } : d)
    } finally { setBusy(false) }
  }

  function openBox() {
    setOpen(true)
    track('notice_click', { what: 'open' })
    if (data && data.unread > 0) {
      void fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'read' }) })
      setData(d => d ? { ...d, unread: 0 } : d)
    }
  }

  if (!data || data.unavailable) return null
  const unread = data.unread
  return (
    <>
      <button type="button" onClick={openBox} aria-label={unread > 0 ? `알림 ${unread}개 안 읽음` : '알림'}
        className="relative flex items-center justify-center w-11 h-11 rounded-[var(--mm-radius-ctl)] text-[color:var(--mm-muted)] hover:text-[color:var(--mm-ink)] hover:bg-[color:var(--mm-panel-alt)] transition-colors">
        <Bell size={20} />
        {unread > 0 && (
          <span aria-hidden className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-4px inline-flex items-center justify-center text-xs font-black tabular-nums"
            style={{ background: 'var(--mm-live-bg)', color: '#FFFFFF', borderRadius: 'var(--mm-radius-chip)', boxShadow: '0 0 0 2px var(--mm-panel)' }}>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {/* 알림함도 머리 줄 밖(body)에서 그린다 — 안에서 그리면 머리 줄에 갇혀 위에 붙고 어두운 바탕이 안 깔렸다 */}
      {open && typeof document !== 'undefined' && createPortal(
      <Sheet open={open} onClose={() => setOpen(false)} title="알림" width="md">
        <div className="space-y-16px break-keep">
          <PushRow state={push} busy={busy} onOn={turnOn} onOff={turnOff} />
          {data.items.length === 0 ? (
            <p className="text-sm py-24px text-center" style={{ color: 'var(--mm-muted)' }}>받은 알림 없음.</p>
          ) : (
            <ul className="space-y-8px">
              {data.items.map(n => <NoticeItem key={n.id} n={n} onGo={() => setOpen(false)} />)}
            </ul>
          )}
        </div>
      </Sheet>,
      document.body,
      )}

      {/* 머리 줄(흐림 효과)이 fixed 의 기준 상자가 돼 화면 위로 붙었다 — body 로 빼서 그린다 */}
      {prompt && push === 'ask' && !onDraftScreen && typeof document !== 'undefined' && createPortal(
        <div role="dialog" aria-label="폰 알림 켜기"
          className="fixed z-[70] left-2 right-2 bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-4 lg:left-auto lg:right-4 lg:w-[360px] max-w-[calc(100vw-16px)] p-16px break-keep"
          style={{ background: 'var(--mm-panel)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-card)', boxShadow: 'var(--mm-shadow-lg)' }}>
          <div className="flex items-start gap-8px">
            <Bell size={18} aria-hidden className="mt-4px shrink-0" style={{ color: 'var(--mm-yellow-strong)' }} />
            <div className="flex-1 min-w-0">
              <div className="font-black text-sm" style={{ color: 'var(--mm-ink)' }}>폰 알림 켜기</div>
              <div className="text-sm" style={{ color: 'var(--mm-ink-soft)' }}>운영진 안내를 폰으로 받기.</div>
            </div>
          </div>
          <div className="mm-seg gap-8px mt-8px">
            <button type="button" onClick={() => { try { localStorage.setItem(PROMPT_KEY, '1') } catch { /* */ } setPrompt(false); track('notice_click', { what: 'prompt_later' }) }}
              className="mm-press min-h-11 px-3 text-sm font-bold rounded-[var(--mm-radius-ctl)] border" style={{ borderColor: 'var(--mm-rule)', color: 'var(--mm-ink-soft)', background: 'var(--mm-panel)' }}>나중에</button>
            <button type="button" disabled={busy} onClick={turnOn}
              className="mm-press min-h-11 px-3 text-sm font-black rounded-[var(--mm-radius-ctl)] disabled:opacity-60" style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>알림 켜기</button>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

function PushRow({ state, busy, onOn, onOff }: { state: PushState; busy: boolean; onOn: () => void; onOff: () => void }) {
  if (state === 'loading') return null
  const box = 'flex items-center justify-between gap-8px pl-16px pr-4px py-4px text-sm'
  const style = { background: 'var(--mm-panel-alt)', borderRadius: 'var(--mm-radius-ctl)', color: 'var(--mm-ink)' }
  const btn = 'mm-press shrink-0 min-h-11 px-3 text-sm font-bold whitespace-nowrap'
  if (state === 'on') return (
    <div className={box} style={style}><span className="inline-flex items-center gap-8px font-bold"><Bell size={16} aria-hidden />폰 알림 켜짐</span>
      <button type="button" disabled={busy} onClick={onOff} className={`${btn} underline underline-offset-2`} style={{ color: 'var(--mm-ink-soft)' }}>끄기</button></div>
  )
  if (state === 'off' || state === 'ask') return (
    <div className={box} style={style}><span className="inline-flex items-center gap-8px font-bold"><BellOff size={16} aria-hidden />폰 알림 꺼짐</span>
      <button type="button" disabled={busy} onClick={onOn} className={`${btn} rounded-[var(--mm-radius-ctl)]`} style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)' }}>켜기</button></div>
  )
  const msg = state === 'denied' ? '알림 막힘 · 브라우저 설정에서 허용'
    : state === 'ios_install' ? '공유 → 홈 화면에 추가 후 알림 가능'
      : <>이 브라우저는 폰 알림 미지원.</>
  return <div className="px-16px py-8px text-sm" style={style}>{msg}</div>
}

function NoticeItem({ n, onGo }: { n: Notice; onGo: () => void }) {
  const bank = n.kind === 'charge' ? n.body?.match(/[\d-]{8,}/)?.[0] ?? null : null
  return (
    <li className="p-16px" style={{ background: n.read_at ? 'var(--mm-panel)' : 'var(--mm-yellow-soft)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}>
      <div className="flex items-baseline justify-between gap-8px">
        <span className="font-black text-sm" style={{ color: 'var(--mm-ink)' }}>{n.title}</span>
        <span className="text-xs whitespace-nowrap shrink-0" style={{ color: 'var(--mm-muted)' }}>{when(n.created_at)}</span>
      </div>
      {n.body && <p className="text-sm mt-4px whitespace-pre-line" style={{ color: 'var(--mm-ink-soft)' }}>{n.body}</p>}
      <div className="flex items-center justify-between gap-8px mt-4px flex-wrap">
        {n.sent_by_label ? <span className="text-xs" style={{ color: 'var(--mm-muted)' }}>{n.sent_by_label}</span> : <span />}
        <span className="inline-flex items-center gap-4px">
          {bank && (
            <button type="button" onClick={() => navigator.clipboard?.writeText(bank).then(() => toast.success('계좌번호 복사'), () => {})}
              className="mm-press inline-flex items-center gap-1 min-h-11 px-2 text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>
              <Copy size={15} aria-hidden />계좌번호 복사
            </button>
          )}
          {n.link && (
            <Link href={n.link} onClick={onGo} className="mm-press inline-flex items-center min-h-11 px-2 text-sm font-bold underline underline-offset-2" style={{ color: 'var(--mm-ink)' }}>열기</Link>
          )}
        </span>
      </div>
    </li>
  )
}

