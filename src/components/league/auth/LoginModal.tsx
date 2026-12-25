'use client'
// 로그인/가입 모달
//   Step 1 · 안내: "지금도 이용 가능하지만 가입하면 더 많은 기능…"
//   Step 2 · 로그인 or 가입 폼 · 탭 전환
//   가입: 아이디 + 실명 + 생년월일 6자리(초기 비밀번호) — 명단 실명과 맞으면 바로 승인(2026-11-10)
//   로그인: 아이디 + 비번 → 성공 시 세션 쿠키 · 컨텍스트 refresh
import { useState, useEffect } from 'react'
import { X, LogIn, UserPlus, ChevronRight, Info } from 'lucide-react'
import { toast } from 'sonner'
import { useOptionalCurrentUser } from '@/contexts/LeagueAuthContext'

interface Props {
  leagueId: string
  onClose: () => void
  /** 처음 열 단계 — 비공개 게이트의 「가입 요청」은 바로 'signup' 으로 연다 */
  initialStep?: Step
}

type Step = 'intro' | 'login' | 'signup'

export default function LoginModal({ leagueId, onClose, initialStep = 'intro' }: Props) {
  const [step, setStep] = useState<Step>(initialStep)
  // 비공개 게이트에서는 프로바이더가 없다 — 그때는 로그인 성공 후 페이지를 새로 받아 게이트를 통과시킨다.
  const auth = useOptionalCurrentUser()

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-16px"
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
      role="dialog"
      aria-modal="true"
      aria-label="로그인"
    >
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div
        className="relative z-10 w-full max-w-md bg-[color:var(--mm-panel)] rounded-md overflow-hidden flex flex-col"
        style={{ border: '1px solid var(--mm-yellow)', boxShadow: 'var(--mm-shadow-lg)' }}
      >
        {/* 헤더 */}
        <div className="flex items-center justify-between px-16px py-16px" style={{ borderBottom: '1px solid var(--mm-rule)' }}>
          <h2 className="font-black text-lg" style={{ color: 'var(--mm-ink)', letterSpacing: '-0.005em' }}>
            {step === 'intro' ? '로그인 안내' : step === 'login' ? '로그인' : '가입 요청'}
          </h2>
          <button onClick={onClose} className="p-1.5 min-h-11 min-w-[36px] flex items-center justify-center rounded-[var(--mm-radius-ctl)] cursor-pointer" style={{ color: 'var(--mm-muted)' }} aria-label="닫기">
            <X size={20} />
          </button>
        </div>

        <div className="p-16px">
          {step === 'intro' && <IntroStep onProceed={() => setStep('login')} />}
          {step === 'login' && (
            <LoginForm
              leagueId={leagueId}
              onSuccess={async () => {
                if (!auth) { toast.success('로그인 성공'); window.location.reload(); return }
                await auth.refresh(); onClose(); toast.success('로그인 성공')
              }}
              onSwitchSignup={() => setStep('signup')}
            />
          )}
          {step === 'signup' && (
            <SignupForm
              leagueId={leagueId}
              onDone={() => setStep('login')}
              onSwitchLogin={() => setStep('login')}
            />
          )}
        </div>
      </div>
    </div>
  )
}

// ─────── Step 1 · 안내 ───────
function IntroStep({ onProceed }: { onProceed: () => void }) {
  return (
    <div className="space-y-16px">
      <div className="flex gap-8px" style={{ background: 'var(--mm-yellow-soft)', border: '1px solid var(--mm-yellow)', padding: '12px 14px', borderRadius: '4px' }}>
        <Info size={16} className="shrink-0 mt-4px" style={{ color: 'var(--mm-yellow-strong)' }} />
        <div className="text-sm leading-relaxed" style={{ color: 'var(--mm-ink)' }}>
          {/* 멀티테넌트 전환(온볼): LoginModal 은 leagueName prop 없이 leagueId 만 받으므로 특정 클럽명 대신 중립 문구 사용 */}
          <p className="font-bold mb-4px">지금도 우리 팀 스탯 서비스를 이용할 수 있어요.</p>
          <p style={{ color: 'var(--mm-ink-soft)' }}>
            가입하면 <b>개인화 대시보드</b> · <b>내 하이라이트</b> 등 더 많은 기능이 열립니다.
          </p>
        </div>
      </div>

      <div className="text-xs space-y-8px pt-4px" style={{ color: 'var(--mm-muted)' }}>
        <p>· 가입은 <b>아이디 · 실명 · 생년월일 6자리</b>만 넣으면 돼요.</p>
        <p>· 명단에 있는 실명이면 바로 시작해요.</p>
        <p>· 처음 비밀번호는 <b>생년월일 6자리</b>예요.</p>
      </div>

      <button
        onClick={onProceed}
        className="w-full flex items-center justify-center gap-2 min-h-11 font-bold text-sm cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--mm-black)]"
        style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: 'none', borderRadius: 'var(--mm-radius-ctl)' }}
      >
        로그인하기
        <ChevronRight size={16} />
      </button>
    </div>
  )
}

// ─────── Step 2 · 로그인 ───────
function LoginForm({ leagueId, onSuccess, onSwitchSignup }: { leagueId: string; onSuccess: () => void | Promise<void>; onSwitchSignup: () => void }) {
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!loginId.trim() || !password) { toast.error('아이디와 비밀번호를 입력하세요'); return }
    setBusy(true)
    try {
      const r = await fetch(`/api/leagues/${leagueId}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: loginId.trim(), password }),
      })
      const d = await r.json()
      if (!r.ok) { toast.error(d.error ?? '로그인 실패'); return }
      await onSuccess()
    } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} className="space-y-16px">
      <FieldLabel>아이디</FieldLabel>
      <input
        type="text"
        value={loginId}
        onChange={e => setLoginId(e.target.value)}
        autoComplete="username"
        className="input"
        style={inputStyle}
        placeholder="아이디 (예전 가입자는 실명)"
      />
      <FieldLabel>비밀번호 (초기값: 생년월일 6자리)</FieldLabel>
      <input
        type="password"
        value={password}
        onChange={e => setPassword(e.target.value)}
        autoComplete="current-password"
        className="input"
        style={inputStyle}
        placeholder="YYMMDD"
      />
      <button
        type="submit"
        disabled={busy}
        className="w-full flex items-center justify-center gap-2 min-h-11 font-bold text-sm cursor-pointer transition-colors"
        style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: 'none', borderRadius: 'var(--mm-radius-ctl)', opacity: busy ? 0.6 : 1 }}
      >
        <LogIn size={16} />
        {busy ? '로그인 중…' : '로그인'}
      </button>
      <div className="text-center pt-8px">
        <button
          type="button"
          onClick={onSwitchSignup}
          className="text-xs font-bold underline cursor-pointer"
          style={{ color: 'var(--mm-muted)' }}
        >
          아직 계정이 없나요? 가입 요청
        </button>
      </div>
      <p className="text-xs text-center pt-8px" style={{ color: 'var(--mm-muted)' }}>
        비밀번호를 잊었다면 운영진에게 초기화를 요청하세요 (초기화 시 <b>123456</b>)
      </p>
    </form>
  )
}

// ─────── Step 3 · 가입 요청 ───────
function SignupForm({ leagueId, onDone, onSwitchLogin }: { leagueId: string; onDone: () => void; onSwitchLogin: () => void }) {
  const [loginId, setLoginId] = useState('')
  const [name, setName] = useState('')
  const [birthdate, setBirthdate] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [rosterNames, setRosterNames] = useState<string[]>([])

  // #4 로스터 이름 자동완성 — 등록명과 불일치로 인한 가입 실패 방지
  // 탈퇴 회원은 지금 새로 가입할 대상이 아니므로 자동완성 후보에서 제외 (activeOnly).
  useEffect(() => {
    fetch(`/api/leagues/${leagueId}/players?activeOnly=1`)
      .then(r => r.ok ? r.json() : [])
      .then((rows: Array<{ name?: string }>) => setRosterNames([...new Set(rows.map(p => p.name).filter((n): n is string => !!n))]))
      .catch(() => { /* 무시 */ })
  }, [leagueId])

  // #5 접수 완료 시 '승인 대기' 플래그 저장 → 재방문 시 로그인 버튼에 배지 노출
  useEffect(() => {
    if (done) { try { localStorage.setItem(`mm_signup_pending:${leagueId}`, '1') } catch { /* 무시 */ } }
  }, [done, leagueId])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    if (!loginId.trim()) { toast.error('아이디를 정해 주세요'); return }
    if (!name.trim()) { toast.error('실명을 입력하세요'); return }
    if (!/^\d{6}$/.test(birthdate)) { toast.error('생년월일은 6자리 (YYMMDD) 로 입력'); return }
    setBusy(true)
    try {
      const r = await fetch(`/api/leagues/${leagueId}/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: loginId.trim(), name: name.trim(), birthdate }),
      })
      const d = await r.json()
      if (!r.ok) {
        if (d.status === 'approved') {
          toast.info('이미 승인된 계정이에요. 로그인하세요.')
          onSwitchLogin()
          return
        }
        if (d.status === 'pending') {
          toast.info(d.message ?? '이미 승인 대기 중')
          setDone(true)
          return
        }
        toast.error(d.error ?? d.message ?? '가입 실패')
        return
      }
      if (d.status === 'approved') {
        // 명단 이름 일치 → 바로 승인 + 로그인 쿠키까지 받았다. 화면을 새로 받아 회원 화면으로 연다
        toast.success(d.message ?? '가입됐어요')
        try { localStorage.setItem(`mm_member:${leagueId}`, '1') } catch { /* 무시 */ }
        window.location.reload()
        return
      }
      setDone(true)
    } finally { setBusy(false) }
  }

  if (done) {
    return (
      <div className="space-y-16px text-center py-16px">
        <div className="text-4xl">✅</div>
        <p className="text-sm font-bold" style={{ color: 'var(--mm-ink)' }}>가입 요청이 접수되었습니다</p>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--mm-muted)' }}>
          운영진이 승인하면 로그인할 수 있어요.<br />
          승인되면 <b>아이디</b>와 <b>생년월일 6자리</b>로 로그인하세요.
        </p>
        <button
          onClick={onDone}
          className="w-full min-h-11 font-bold text-sm cursor-pointer"
          style={{ background: 'var(--mm-panel-alt)', color: 'var(--mm-ink)', border: '1px solid var(--mm-rule)', borderRadius: 'var(--mm-radius-ctl)' }}
        >
          로그인 화면으로
        </button>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="space-y-16px">
      <FieldLabel>아이디</FieldLabel>
      <input
        type="text"
        value={loginId}
        onChange={e => setLoginId(e.target.value)}
        className="input"
        style={inputStyle}
        placeholder="자유롭게 (2~20자)"
        autoComplete="username"
      />
      <FieldLabel>실명</FieldLabel>
      <input
        type="text"
        value={name}
        onChange={e => setName(e.target.value)}
        className="input"
        style={inputStyle}
        placeholder="실명 (예: 김도윤)"
        list="mm-roster-names"
        autoComplete="off"
      />
      <datalist id="mm-roster-names">
        {rosterNames.map(n => <option key={n} value={n} />)}
      </datalist>
      <FieldLabel>생년월일 6자리 (초기 비밀번호로 사용)</FieldLabel>
      <input
        type="text"
        inputMode="numeric"
        pattern="\d{6}"
        maxLength={6}
        value={birthdate}
        onChange={e => setBirthdate(e.target.value.replace(/[^\d]/g, '').slice(0, 6))}
        className="input"
        style={inputStyle}
        placeholder="예: 900101 (YYMMDD)"
      />
      <p className="text-xs break-keep" style={{ color: 'var(--mm-muted)' }}>
        · 아이디는 한글·영문·숫자로 자유롭게 정해요.<br />
        · 명단에 있는 실명이면 <b>바로 시작</b>해요.<br />
        · 생년월일 6자리가 <b>처음 비밀번호</b>예요.<br />
        · 명단에 없으면 운영진이 승인한 뒤 열려요.
      </p>
      <button
        type="submit"
        disabled={busy}
        className="w-full flex items-center justify-center gap-2 min-h-11 font-bold text-sm cursor-pointer transition-colors"
        style={{ background: 'var(--mm-yellow)', color: 'var(--mm-black)', border: 'none', borderRadius: 'var(--mm-radius-ctl)', opacity: busy ? 0.6 : 1 }}
      >
        <UserPlus size={16} />
        {busy ? '접수 중…' : '가입 요청'}
      </button>
      <div className="text-center pt-8px">
        <button
          type="button"
          onClick={onSwitchLogin}
          className="text-xs font-bold underline cursor-pointer"
          style={{ color: 'var(--mm-muted)' }}
        >
          ← 로그인 화면으로
        </button>
      </div>
    </form>
  )
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="block text-xs font-black mt-16px mb-4px" style={{ color: 'var(--mm-muted)' }}>
      {children}
    </label>
  )
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  background: 'var(--mm-panel-alt)',
  color: 'var(--mm-ink)',
  border: '1px solid var(--mm-rule)',
  borderRadius: '3px',
  fontSize: '17px',
  minHeight: 44,
  outline: 'none',
}
