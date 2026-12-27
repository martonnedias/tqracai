-- OPCIONAL: limpeza automática da tabela tentativas_acesso (contador de tentativas; só cresce). Rode no SQL Editor.
-- Apaga, a cada hora, as tentativas com mais de 2 dias (as janelas de bloqueio são de no máximo 30 minutos).
-- Precisa do pg_cron (já ligado na migração 37).
create or replace function app_private.limpar_tentativas() returns void
language sql security definer set search_path = '' as $$
  delete from public.tentativas_acesso where criado_em < now() - interval '2 days'
$$;
revoke all on function app_private.limpar_tentativas() from public, anon, authenticated;
select cron.schedule('limpar_tentativas', '17 * * * *', 'select app_private.limpar_tentativas()');
-- Para desligar: select cron.unschedule('limpar_tentativas');
