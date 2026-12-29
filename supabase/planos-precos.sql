-- Atualiza preços/limites dos planos (rodar no SQL Editor do Supabase)
update public.plan_catalog set price_brl_cents=0,     daily_message_limit=500,   model_id='nemotron-lightning-free'       where id='free';
update public.plan_catalog set price_brl_cents=2990,  daily_message_limit=2000,  model_id='gemma-4-26b' where id='plus';
update public.plan_catalog set price_brl_cents=5990,  daily_message_limit=5000,  model_id='gemma-4-31b'         where id='pro';
update public.plan_catalog set price_brl_cents=9990, daily_message_limit=10000, model_id='glm-5-3-ultra'       where id='ultra';
