-- 145: 운영진이 회원 대신 정규권을 「외상」으로 사 주기 (2026-12-01 운영진)
--
-- 포인트가 모자란 회원에게 운영진이 정규권을 먼저 사 주고, 잔액을 마이너스(미납)로 둔다.
-- 나중에 입금하면 자동 충전이 잔액에 더해져 미납이 저절로 채워진다.
--
-- 지키는 선:
--  · 외상은 잔액이 0 이상일 때만 — 이미 마이너스면 막는다(미납이 쌓이지 않게, 최대 정규권 한 장 값).
--  · 판매 기간·정원·한 달 한 장·비정규 티켓 할인은 6인자판과 똑같다.
--  · 잔액이 충분하면 외상이 아니라 평소처럼 산다(wallet_apply).
--  · 마이너스 동안 다른 지출(티켓·게스트비)은 wallet_apply 가 그대로 막는다. 충전(+)은 늘 된다.
--  · 환불 가능 금액(wallet_refundable)은 GREATEST(0, LEAST(잔액, …)) 라 마이너스면 0.

CREATE OR REPLACE FUNCTION public.wallet_buy_regular_pass(
  p_team_id uuid, p_player_id uuid, p_month date, p_use_tickets integer, p_actor text, p_free boolean, p_credit boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_sale wallet_pass_sales;
  v_rules JSONB;
  v_price INTEGER;
  v_unit INTEGER;
  v_sold INTEGER;
  v_have INTEGER;
  v_n INTEGER;
  v_pay INTEGER;
  v_ledger_id UUID;
  v_label TEXT;
  v_memo TEXT;
  v_balance INTEGER;
BEGIN
  SELECT * INTO v_sale FROM wallet_pass_sales WHERE team_id = p_team_id AND month = p_month FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'wallet: 이 달 정규권은 아직 판매하지 않아요'; END IF;
  IF now() < v_sale.opens_at THEN RAISE EXCEPTION 'wallet: 정규권 판매가 아직 열리지 않았어요'; END IF;
  IF now() >= v_sale.closes_at OR v_sale.closed_early_at IS NOT NULL THEN RAISE EXCEPTION 'wallet: 정규권 판매가 마감됐어요'; END IF;

  IF EXISTS (SELECT 1 FROM wallet_tickets WHERE team_id = p_team_id AND league_player_id = p_player_id
              AND kind = 'regular_pass' AND month = p_month AND status <> 'returned') THEN
    RAISE EXCEPTION 'wallet: 이미 그 달 정규권이 있습니다';
  END IF;
  SELECT count(*) INTO v_sold FROM wallet_tickets
   WHERE team_id = p_team_id AND kind = 'regular_pass' AND month = p_month AND status <> 'returned';
  IF v_sold >= v_sale.capacity THEN RAISE EXCEPTION 'wallet: 정규권이 다 팔렸어요(정원 %명)', v_sale.capacity; END IF;

  SELECT wallet_rules INTO v_rules FROM teams WHERE id = p_team_id;
  v_price := (v_rules->>'regular_pass_price')::INTEGER;
  v_unit := COALESCE((v_rules->>'non_regular_price')::INTEGER, 0);
  IF v_price IS NULL OR v_price <= 0 THEN RAISE EXCEPTION 'wallet: 티켓 가격이 정해지지 않았습니다'; END IF;

  SELECT count(*) INTO v_have FROM wallet_tickets
   WHERE team_id = p_team_id AND league_player_id = p_player_id AND kind = 'non_regular' AND status = 'active';
  v_n := GREATEST(0, LEAST(COALESCE(p_use_tickets, 0), v_have, CASE WHEN v_unit > 0 THEN v_price / v_unit ELSE 0 END));
  v_pay := v_price - v_n * v_unit;
  IF COALESCE(p_free, false) THEN v_n := 0; v_pay := 0; END IF;
  v_label := TO_CHAR(p_month, 'YYYY"년" FMMM"월"');

  IF v_n > 0 THEN
    UPDATE wallet_tickets SET status = 'used', used_note = '정규권 할인 (' || v_label || ')', actor_label = p_actor, updated_at = now()
     WHERE id IN (SELECT id FROM wallet_tickets
                   WHERE team_id = p_team_id AND league_player_id = p_player_id AND kind = 'non_regular' AND status = 'active'
                   ORDER BY created_at, id LIMIT v_n FOR UPDATE);
  END IF;

  v_memo := '정규권 ' || v_label || CASE WHEN COALESCE(p_free, false) THEN ' (운영진 무료)' WHEN v_n > 0 THEN ' (비정규 티켓 ' || v_n || '장 할인)' ELSE '' END;
  IF v_pay > 0 THEN
    IF COALESCE(p_credit, false) THEN
      INSERT INTO wallet_balances (team_id, league_player_id) VALUES (p_team_id, p_player_id) ON CONFLICT DO NOTHING;
      SELECT balance INTO v_balance FROM wallet_balances
       WHERE team_id = p_team_id AND league_player_id = p_player_id FOR UPDATE;
      IF v_balance < 0 THEN
        RAISE EXCEPTION 'wallet: 이미 미납 포인트가 있어요(잔액 %) — 먼저 충전해야 외상으로 살 수 있어요', v_balance;
      END IF;
      IF v_balance >= v_pay THEN
        SELECT id INTO v_ledger_id FROM wallet_apply(p_team_id, p_player_id, 'purchase', -v_pay, v_memo, 'ticket', NULL, p_actor);
      ELSE
        v_memo := v_memo || ' · 외상(미납 ' || (v_pay - v_balance) || 'P)';
        UPDATE wallet_balances SET balance = v_balance - v_pay, updated_at = now()
         WHERE team_id = p_team_id AND league_player_id = p_player_id;
        INSERT INTO wallet_ledger (team_id, league_player_id, kind, amount, balance_after, memo, ref_type, ref_id, actor_label)
        VALUES (p_team_id, p_player_id, 'purchase', -v_pay, v_balance - v_pay, v_memo, 'ticket', NULL, p_actor)
        RETURNING id INTO v_ledger_id;
      END IF;
    ELSE
      SELECT id INTO v_ledger_id FROM wallet_apply(p_team_id, p_player_id, 'purchase', -v_pay, v_memo, 'ticket', NULL, p_actor);
    END IF;
  END IF;
  INSERT INTO wallet_tickets (team_id, league_player_id, kind, month, price, purchase_ledger_id, actor_label)
  VALUES (p_team_id, p_player_id, 'regular_pass', p_month, v_pay, v_ledger_id, p_actor);
  RETURN v_n;
END;
$function$;

REVOKE ALL ON FUNCTION wallet_buy_regular_pass(UUID, UUID, DATE, INTEGER, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon, authenticated;
