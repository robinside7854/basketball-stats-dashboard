-- 151: 회원 알림 — 앱 안 알림함 + 폰 푸시 (2026-12-08 운영진)
--
-- 왜
--   포인트 부족 같은 일로 운영진이 회원에게 따로 카톡을 보내야 했다. 운영진이 앱에서 바로 보낸다.
--   ① 알림함(league_notices) — 회원마다 한 줄. 홈 머리 종 아이콘에 안 읽은 수.
--   ② 폰 푸시(league_push_subscriptions) — 그 회원 기기로 같은 글을 보낸다.
--      2026-08-13 에 쓰는 사람이 없어 지웠던 표(096)를 회원 단위로 다시 만든다.
--   회원 기본값은 「알림 켬」 — league_user_accounts.push_off 가 false.
--
-- 지우거나 고치는 데이터 없음(새 표 둘 + 칸 하나).

CREATE TABLE IF NOT EXISTS public.league_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
  league_player_id uuid NOT NULL REFERENCES public.league_players(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'notice',      -- notice(운영진 글) · charge(충전 안내)
  title text NOT NULL,
  body text,
  link text,                                -- 누르면 갈 앱 안 주소(/league/... 로 시작)
  sent_by_label text,                       -- 보낸 운영진 이름표
  pushed integer NOT NULL DEFAULT 0,        -- 폰으로 보낸 기기 수
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX IF NOT EXISTS league_notices_player_idx
  ON public.league_notices (league_id, league_player_id, created_at DESC);
ALTER TABLE public.league_notices ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.league_push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
  league_player_id uuid NOT NULL REFERENCES public.league_players(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_ok_at timestamptz
);
CREATE INDEX IF NOT EXISTS league_push_subscriptions_player_idx
  ON public.league_push_subscriptions (league_id, league_player_id);
-- 공개 정책 없음 → 서버(service role)만 읽고 쓴다. endpoint 는 준민감 식별자.
ALTER TABLE public.league_push_subscriptions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.league_user_accounts
  ADD COLUMN IF NOT EXISTS push_off boolean NOT NULL DEFAULT false;
