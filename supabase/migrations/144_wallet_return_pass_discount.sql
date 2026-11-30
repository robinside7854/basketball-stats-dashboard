-- =============================================
-- 144_wallet_return_pass_discount.sql
-- 할인받은 정규권을 돌려주면 할인에 쓴 비정규 티켓도 되돌린다 (2026-11-30 운영진)
-- =============================================
-- 왜: 정규권은 남은 비정규 티켓으로 할인해 살 수 있다(134 — 장당 비정규 가격, 28,000P 면 최대 2장).
--     그런데 돌려주기(wallet_return_ticket)는 「실제로 낸 포인트」(정규권 행 price)만 돌려줘서,
--     할인에 쓴 티켓은 「사용됨」으로 남아 회원이 그만큼 잃었다.
-- 바뀌는 것: 정규권을 돌려줄 때
--   ① 낸 포인트는 지금처럼 장부 'refund' 행으로 돌려주고(0P 면 장부 행 없음)
--   ② 그 정규권 할인에 쓴 비정규 티켓(used_note = '정규권 할인 (YYYY년 M월)', 같은 사람)을 다시 '사용 전'으로 돌린다.
--      티켓 행은 지우지 않는다 — used_note 에 되돌린 사실을 남긴다.
--   비정규 티켓 한 장 돌려주기는 그대로(그 티켓 값 포인트 환불).
-- 장부·잔액은 지금처럼 wallet_apply 로만 바꾼다.
-- =============================================

CREATE OR REPLACE FUNCTION wallet_return_ticket(
  p_team_id UUID, p_ticket_id UUID, p_note TEXT, p_actor TEXT
) RETURNS wallet_tickets
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_t wallet_tickets;
  v_ledger wallet_ledger;
  v_label TEXT;
BEGIN
  SELECT * INTO v_t FROM wallet_tickets WHERE id = p_ticket_id AND team_id = p_team_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'wallet: 티켓을 찾을 수 없습니다'; END IF;
  IF v_t.status = 'returned' THEN RAISE EXCEPTION 'wallet: 이미 돌려준 티켓입니다'; END IF;
  IF v_t.price > 0 THEN
    v_ledger := wallet_apply(p_team_id, v_t.league_player_id, 'refund', v_t.price,
      CASE WHEN v_t.kind = 'regular_pass' THEN '정규권 ' || TO_CHAR(v_t.month, 'YYYY"년" FMMM"월"') ELSE '비정규 티켓' END
        || ' 돌려줌' || COALESCE(' — ' || NULLIF(p_note, ''), ''),
      'ticket', v_t.id, p_actor);
  END IF;

  -- 정규권이면 할인에 쓴 비정규 티켓도 되돌린다(144)
  IF v_t.kind = 'regular_pass' THEN
    v_label := TO_CHAR(v_t.month, 'YYYY"년" FMMM"월"');
    UPDATE wallet_tickets
       SET status = 'active', used_date = NULL,
           used_note = '정규권 ' || v_label || ' 돌려줘서 되돌림', actor_label = p_actor, updated_at = now()
     WHERE team_id = p_team_id AND league_player_id = v_t.league_player_id
       AND kind = 'non_regular' AND status = 'used'
       AND used_note = '정규권 할인 (' || v_label || ')';
  END IF;

  UPDATE wallet_tickets SET status = 'returned', return_ledger_id = v_ledger.id, returned_by_label = p_actor,
         returned_note = p_note, updated_at = now()
   WHERE id = v_t.id RETURNING * INTO v_t;
  RETURN v_t;
END;
$$;

-- CREATE OR REPLACE 는 권한을 그대로 두지만, 같은 줄을 다시 적어 둔다(바깥에서 못 부르게).
REVOKE ALL ON FUNCTION wallet_return_ticket(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
