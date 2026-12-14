-- 드래프트 참관인(2026-12-14 운영진) — 세션 설정에서 켜면 로그인한 회원 누구나 진행 화면을 보고
-- 응원 채팅을 보낼 수 있다(무대 관중석에 말풍선으로 날아간다). 기본은 끔.
alter table public.league_drafts
  add column if not exists observer_on boolean not null default false;

-- 채팅에 참관인 역할 + 보낸 회원(도배 막기용)
alter table public.league_draft_chat
  drop constraint if exists league_draft_chat_sender_role_check;
alter table public.league_draft_chat
  add constraint league_draft_chat_sender_role_check
  check (sender_role = any (array['manager'::text, 'supervisor'::text, 'observer'::text]));
alter table public.league_draft_chat
  add column if not exists sender_player_id uuid;
