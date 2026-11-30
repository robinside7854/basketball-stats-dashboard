---
name: static-audit
description: "Only when a security or performance audit is asked for (ship-check asks by name, and a release proposes it without running it): a static audit of AI-built code against documented trust boundaries or for N+1 queries, request waterfalls, over-fetching, missing indexes and caching."
argument-hint: "security | performance | both, then <path or area> | <base>..<head> | changes; the scope defaults to the whole repository"
allowed-tools: Read, Grep, Glob, Task, Bash(git status:*), Write(docs/audits/**)
---

> **온볼 적용 메모 (2026-11-30 복사 — 원본 phuryn/product-engineering `ai-shipping` @ fc9b200, MIT · 원문은 아래 그대로)**
> - 이 저장소에서 부르는 법: `/static-audit` (원문의 `/ai-shipping:static-audit`·`$ai-shipping:…` 는 원 꾸러미 이름이다).
> - **의도 문서 = `CLAUDE.md`(역할·권한·월렛·참가신청·통계 정본 규칙) + `docs/onball-current-state.md`.** 원문의 `documentation/*.md`·`permissions.md`·`flows.md`·`architecture.md` 자리다. 따로 만들지 않는다.
> - 보고서 자리 = `docs/audits/`(원문의 `reports/`). 시험 목록(커버리지 맵) 자리 = `docs/tests.md`.
> - 여기 없는 스킬: `shipping-artifacts`·`document-app`·`ship-check`·`test-harness` → 위 의도 문서로 대신한다(문서를 새로 만들자고 하지 말 것). `code-review` → Claude Code 기본 `/code-review`.
> - 이 저장소 규칙이 원문보다 앞선다: 사용자에게 보이는 글은 한국어(쉬운 말) · 점검은 코드를 고치지 않는다 · DB 는 읽기만(쓰기 SQL 은 `CLAUDE.md` 의 Supabase 가드레일) · 게이트는 `npx tsc --noEmit`(CI 없음).
> - 찾은 문제마다 **운영 DB 를 읽어 실제 피해·규모를 확인**한 뒤 보고한다(2026-11-30 월렛·캐시 점검에서 효과가 컸다).


# Static audit

**Open the audit's reference before reading any code: it holds the whole procedure.** For security, open `references/security.md`. For performance, open `references/performance.md`. Follow each selected reference as written; this file only chooses between them.

**Run only the audit or audits the request asks for.** Open both references when the user asks for both or the ship check calls for both. If the request gives no audit type, ask which to run.

**Propose static audits during a release and run them only on request.**

**Give the audit type before the optional scope when invoking by name.** Use `security`, `performance` or `both`. For example, `/ai-shipping:static-audit both changes` asks for both audits on the uncommitted working tree.

## How you can tell it worked

Each requested audit has its own report for the requested scope with cited findings and the verification record its procedure calls for.
