'use client'
// 파란날개 클릭 측정 (2026-12-22 사용자 「사람들이 어딜 많이 누르는지 — 미라클처럼」)
//   미라클은 화면마다 `track('home_click', { what })` 를 하나씩 단다. 파란날개는 화면이 적고 자주 바뀌어
//   (main) 레이아웃 한 곳에서 모든 단추·링크 누름을 받아 `pnd_click` 하나로 보낸다.
//   Vercel → Analytics → Events → pnd_click 에서 `page`(어느 화면) × `what`(무엇을 눌렀나)로 본다.
//   ⚠ 개인 정보 금지 — 선수 이름이 든 단추(.pnd-name · 「선수」 aria-label)는 「선수 이름」 한 칸으로 묶고,
//     그 밖의 글자에 든 명단 이름(청년부·장년부 명단을 한 번 받아 둠)은 「선수」로 바꾼다.
//     숫자(점수·등번호)는 #으로 바꿔 같은 단추가 한 줄로 모이게 한다.
//   특정 단추에 이름을 붙이고 싶으면 data-track="이름" 을 단다(그게 먼저).
import { useEffect } from 'react'
import { track } from '@vercel/analytics'

// 명단 이름 — 첫 누름 때 한 번 받는다(이름이 긴 것부터 바꿔 「김민」이 「김민수」를 먼저 먹지 않게)
let namesP: Promise<string[]> | null = null
function loadNames(): Promise<string[]> {
  namesP ??= Promise.all(['youth', 'senior'].map(t =>
    fetch(`/api/players?team=${t}`).then(r => (r.ok ? r.json() : [])).catch(() => [])))
    .then(lists => lists.flat()
      .map((p: { name?: string }) => String(p?.name ?? '').trim())
      .filter(n => n.length >= 2)
      .sort((a, b) => b.length - a.length))
  return namesP
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

/** /paranalgae/youth/highlights/<uuid> → youth/highlights/:id */
function pageKey(path: string): string {
  const parts = path.split('/').filter(Boolean)
  const rest = parts.slice(1).join('/') || 'root'
  return rest.replace(UUID, ':id')
}

/** 누른 순간의 글자(이름 가리기 전). 고정 이름이면 { fixed } */
function rawLabel(el: HTMLElement): { fixed?: string; text?: string } {
  const named = el.closest<HTMLElement>('[data-track]')
  if (named?.dataset.track) return { fixed: named.dataset.track }
  if (el.matches('.pnd-name') || el.querySelector('.pnd-name')) return { fixed: '선수 이름' }
  const aria = el.getAttribute('aria-label') ?? ''
  if (/선수/.test(aria)) return { fixed: '선수 이름' }
  const text = (el.innerText || aria || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim()
  if (!text) return { fixed: el.tagName === 'A' ? '링크(글자 없음)' : '단추(글자 없음)' }
  return { text }
}

function hideNames(text: string, names: string[]): string {
  let out = text
  for (const n of names) if (out.includes(n)) out = out.split(n).join('선수')
  return out.replace(/\d+/g, '#').slice(0, 40)
}

export default function PndClickTracker() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      const el = target?.closest<HTMLElement>('button, a, [role="button"], [role="tab"], summary')
      if (!el || el.closest('[data-no-track]')) return
      // 누른 순간의 화면·글자를 먼저 잡는다(누른 뒤 화면이 바뀔 수 있다)
      const page = pageKey(window.location.pathname)
      const raw = rawLabel(el)
      const send = (what: string) => { try { track('pnd_click', { page, what }) } catch { /* 측정 실패는 무시 */ } }
      if (raw.fixed) send(raw.fixed)
      else loadNames().then(names => send(hideNames(raw.text ?? '', names)))
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])
  // 화면 이동은 Vercel Analytics 가 페이지뷰로 따로 센다 — 여기선 누름만
  return null
}
