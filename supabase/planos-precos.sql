-- Atualiza preços/limites dos planos (rodar no SQL Editor do Supabase)
update public.plan_catalog set price_brl_cents=0,     daily_message_limit=500,   model_id='glm-5-3-free'       where id='free';
update public.plan_catalog set price_brl_cents=3990,  daily_message_limit=2000,  model_id='nemotron-ultra-free' where id='plus';
update public.plan_catalog set price_brl_cents=7990,  daily_message_limit=5000,  model_id='gemma-4-31b'         where id='pro';
update public.plan_catalog set price_brl_cents=12990, daily_message_limit=10000, model_id='academy-astra'       where id='ultra';
