-- 141 · AI 분석 채팅 기록 (2026-11-29 운영진)
-- 회원마다 최근 10개를 화면에 보인다(라우트가 오래된 것은 지운다). 하루 사용 한도도 이 표로 센다.
-- 서버(service_role)만 읽고 쓴다 — 외부 역할 권한 없음.
create table if not exists ai_chat_history (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references leagues(id) on delete cascade,
  account_id uuid not null references league_user_accounts(id) on delete cascade,
  question text not null,
  answer text not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_chat_history_acc_idx on ai_chat_history(account_id, created_at desc);
alter table ai_chat_history enable row level security;
revoke all on ai_chat_history from anon, authenticated;
