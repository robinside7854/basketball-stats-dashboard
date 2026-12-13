-- 드래프트 세션별 채팅 켜기/끄기(2026-12-13 운영진 — 실시간 드래프트라 기본은 끔)
-- 끈 세션은 PC 오른쪽에 채팅 대신 「팀별 픽」 사이드바가 붙는다.
alter table public.league_drafts
  add column if not exists chat_on boolean not null default false;
