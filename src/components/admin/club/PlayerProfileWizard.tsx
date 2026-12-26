'use client'
// 선수 개인 프로필 만들기 (2026-12-26) — 한 화면 폼 → POST /api/admin/clubs/player
//   만들면 비공개 대회 묶음이 하나 생긴다. 대회·경기 등록과 기록은 그 화면의 「경기」 탭에서.
import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Check, Copy, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

const box = 'rounded-xl border border-[var(--mm-rule)] bg-[var(--mm-panel)] p-4 space-y-3'
const input = 'w-full min-h-11 px-3 rounded-lg border border-[var(--mm-rule)] bg-[var(--mm-paper,transparent)] text-[var(--mm-ink)] text-base'
const label = 'block text-sm font-semibold text-[var(--mm-ink)] break-keep'
const hint = 'text-xs text-[var(--mm-muted)] break-keep'
const POS = [['G', '가드'], ['F', '포워드'], ['C', '센터']] as const

export default function PlayerProfileWizard() {
  const [name, setName] = useState('')
  const [team, setTeam] = useState('')
  const [slug, setSlug] = useState('')
  const [number, setNumber] = useState('')
  const [position, setPosition] = useState('')
  const [height, setHeight] = useState('')
  const [birth6, setBirth6] = useState('')
  const [mates, setMates] = useState('')
  const [account, setAccount] = useState(false)
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ team_id: string; path: string; account: boolean } | null>(null)

  const slugOk = /^[a-z][a-z0-9-]{1,29}$/.test(slug)
  const birthOk = !birth6 || /^\d{6}$/.test(birth6)
  const can = !!name.trim() && !!team.trim() && slugOk && birthOk && consent && (!account || /^\d{6}$/.test(birth6))

  async function create() {
    setBusy(true)
    try {
      const r = await fetch('/api/admin/clubs/player', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player_name: name, team_name: team, org_slug: slug, number, position, height_cm: height, birth6, teammate_numbers: mates, make_account: account }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? '만들지 못했어요')
      setDone(j)
    } catch (e) { toast.error(e instanceof Error ? e.message : '만들지 못했어요') }
    finally { setBusy(false) }
  }

  if (done) {
    const url = typeof window !== 'undefined' ? `${window.location.origin}${done.path}` : done.path
    const copy = (t: string) => navigator.clipboard.writeText(t).then(() => toast.success('복사했어요'), () => toast.error('복사하지 못했어요'))
    return (
      <section className="max-w-xl space-y-4">
        <div className={box}>
          <p className="text-lg font-black text-[var(--mm-ink)] break-keep flex items-center gap-2"><Check size={20} className="text-[var(--mm-positive)]" /><span>선수 프로필을 만들었어요</span></p>
          <p className="text-sm font-semibold text-[var(--mm-ink)] break-keep">{name} · {team}</p>
          <p className={hint}>비공개예요. 로그인한 사람만 봐요.</p>
          <p className={hint}>다음 = 「경기」 탭에서 대회와 경기 등록.</p>
          {done.account && <p className={hint}>보호자 로그인 = 아이디 {name} · 비밀번호 생년월일 6자리.</p>}
          <div className="flex items-center gap-2 rounded-lg border border-[var(--mm-rule)] p-2">
            <span className="flex-1 text-sm text-[var(--mm-ink)] [overflow-wrap:anywhere]">{url}</span>
            <button onClick={() => copy(url)} className="mm-press shrink-0 min-h-11 px-3 rounded-lg border border-[var(--mm-rule)] text-sm inline-flex items-center gap-1"><Copy size={14} />주소</button>
          </div>
        </div>
        <div className="flex gap-2">
          <Link href={`/admin/clubs/${done.team_id}`} className="flex-1 text-center min-h-11 leading-[2.75rem] rounded-lg border border-[var(--mm-rule)] text-sm text-[var(--mm-ink)]">설정 보기</Link>
          <a href={done.path} target="_blank" rel="noreferrer" className="flex-1 text-center min-h-11 leading-[2.75rem] rounded-lg bg-[var(--mm-ink)] text-[var(--mm-panel)] text-sm font-semibold">프로필 화면 열기</a>
        </div>
      </section>
    )
  }

  return (
    <section className="max-w-xl space-y-4">
      <Link href="/admin" className="inline-flex items-center gap-1 text-sm text-[var(--mm-muted)] min-h-11"><ArrowLeft size={16} />동호회 목록</Link>
      <h1 className="text-xl font-black text-[var(--mm-ink)] break-keep">선수 프로필 만들기</h1>
      <p className={hint}>선수 한 명의 대회 기록을 쌓는 비공개 묶음이에요.</p>

      <div className={box}>
        <div className="space-y-1">
          <label className={label} htmlFor="pp-name">선수 이름</label>
          <input id="pp-name" className={input} value={name} onChange={e => setName(e.target.value)} placeholder="예: 홍길동" maxLength={20} />
        </div>
        <div className="space-y-1">
          <label className={label} htmlFor="pp-team">소속 팀</label>
          <input id="pp-team" className={input} value={team} onChange={e => setTeam(e.target.value)} placeholder="예: 부산 KCC U10" maxLength={20} />
          <p className={hint}>대회마다 팀 이름이 달라도 하나로 적어요.</p>
        </div>
        <div className="space-y-1">
          <label className={label} htmlFor="pp-slug">주소</label>
          <input id="pp-slug" className={input} value={slug} onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} placeholder="예: gildong" maxLength={30} />
          <p className={hint}>영문 소문자로 시작 · 영문·숫자·하이픈.</p>
          {slug && !slugOk && <p className="text-xs text-[var(--mm-negative)] break-keep">두 글자 이상, 영문 소문자로 시작해야 해요.</p>}
        </div>
      </div>

      <div className={box}>
        <p className={label}>선수 정보 (나중에 고칠 수 있어요)</p>
        <div className="grid grid-cols-2 gap-2">
          <input aria-label="등번호" inputMode="numeric" className={input} value={number} onChange={e => setNumber(e.target.value.replace(/\D/g, '').slice(0, 2))} placeholder="등번호" />
          <input aria-label="키(cm)" inputMode="numeric" className={input} value={height} onChange={e => setHeight(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="키(cm)" />
        </div>
        <div className="mm-seg gap-2" role="group" aria-label="포지션">
          {POS.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={position === k} onClick={() => setPosition(p => p === k ? '' : k)}
              className={`mm-press min-h-11 px-3 rounded-lg border text-sm font-bold ${position === k ? 'border-[var(--mm-ink)] bg-[var(--mm-ink)] text-[var(--mm-panel)]' : 'border-[var(--mm-rule)] text-[var(--mm-ink)]'}`}>{l}</button>
          ))}
        </div>
        <div className="space-y-1">
          <label className={label} htmlFor="pp-birth">생년월일 6자리 (선택)</label>
          <input id="pp-birth" inputMode="numeric" className={input} value={birth6} onChange={e => setBirth6(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="예: 160305" />
        </div>
        <label className="flex items-center gap-2 min-h-11 text-sm text-[var(--mm-ink)] break-keep">
          <input type="checkbox" checked={account} onChange={e => setAccount(e.target.checked)} className="size-5" />
          보호자 로그인 계정 같이 만들기
        </label>
        <p className={hint}>아이디 = 선수 이름 · 비밀번호 = 생년월일 6자리.</p>
      </div>

      <div className={box}>
        <label className={label} htmlFor="pp-mates">동료 등번호 (선택)</label>
        <input id="pp-mates" className={input} value={mates} onChange={e => setMates(e.target.value)} placeholder="예: 4, 7, 11, 23" />
        <p className={hint}>동료는 이름 없이 등번호로만 적어요.</p>
        <p className={hint}>패스를 주고받은 장면 기록에 써요.</p>
      </div>

      <label className={`${box} flex items-start gap-2 !space-y-0`}>
        <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="size-5 mt-0.5 shrink-0" />
        <span className="text-sm text-[var(--mm-ink)] break-keep">선수(미성년이면 보호자) 동의를 받았어요.</span>
      </label>

      <button disabled={!can || busy} onClick={create} className="mm-press w-full min-h-11 rounded-lg bg-[var(--mm-ink)] text-[var(--mm-panel)] text-sm font-semibold disabled:opacity-40 inline-flex items-center justify-center gap-1">
        {busy && <Loader2 size={14} className="animate-spin" />}선수 프로필 만들기
      </button>
    </section>
  )
}
