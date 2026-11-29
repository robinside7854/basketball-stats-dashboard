-- 142 · AI 분석 질문 영구 보관 (2026-11-29 운영진)
-- 화면용 ai_chat_history(최근 10개, 지움)와 따로 — 질문 글만 지우지 않고 모은다(답은 안 남김).
create table if not exists ai_questions (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references leagues(id) on delete cascade,
  account_id uuid references league_user_accounts(id) on delete set null,
  league_player_id uuid references league_players(id) on delete set null,
  question text not null,
  ok boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists ai_questions_league_idx on ai_questions(league_id, created_at desc);
alter table ai_questions enable row level security;
revoke all on ai_questions from anon, authenticated;
