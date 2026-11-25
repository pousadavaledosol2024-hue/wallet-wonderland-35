-- Run as a privileged diagnostic session. This verification always rolls back.
BEGIN;
SELECT set_config('request.jwt.claims', '{"sub":"e8aaf4fe-d8fd-4297-b4c0-5ca1952c31d2","role":"authenticated"}', true);
DO $$
DECLARE rid uuid; counts jsonb; report jsonb; expected numeric; ota numeric;
BEGIN
  SELECT id INTO rid FROM public.cash_registers WHERE user_id=public.account_owner() AND status='aberto' FOR UPDATE;
  IF rid IS NULL THEN RAISE EXCEPTION 'This verification needs an open test register'; END IF;
  SELECT jsonb_object_agg(method, amount), sum(amount) INTO counts, expected FROM (
    SELECT method, coalesce((SELECT sum(CASE WHEN movement_type IN('venda','suprimento') THEN amount ELSE -amount END) FROM public.cash_movements WHERE cash_register_id=rid AND voided_at IS NULL AND public.cash_method(payment_method)=method),0) + CASE WHEN method='Dinheiro' THEN (SELECT opening_amount FROM public.cash_registers WHERE id=rid) ELSE 0 END AS amount
    FROM unnest(ARRAY['Dinheiro','Pix','Crédito','Débito','Outros']) AS method
  ) amounts;
  SELECT coalesce(sum(CASE WHEN movement_type IN('venda','suprimento') THEN amount ELSE -amount END),0) INTO ota FROM public.cash_movements WHERE cash_register_id=rid AND voided_at IS NULL AND public.is_ota_payment(payment_method);
  report:=public.close_cash(rid, counts, 'Rollback verification of separate platform payments');
  IF (report->>'expected')::numeric<>expected OR (report->>'difference')::numeric<>0 THEN RAISE EXCEPTION 'Platform payments polluted physical cash'; END IF;
  IF (report->'ota'->>'total')::numeric<>ota THEN RAISE EXCEPTION 'Separate platform subtotal does not match'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.cash_registers WHERE id=rid AND closing_history->-1->'report'->'ota'=report->'ota') THEN RAISE EXCEPTION 'Platform subtotal missing from closure history'; END IF;
END $$;
ROLLBACK;