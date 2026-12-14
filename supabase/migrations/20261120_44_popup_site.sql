-- Popup do site (promoções e avisos). Configurado no painel, módulo Marketing > "Popup do site".
-- * popup_site: configuração única (jsonb validado no servidor) + versão; mudar a versão faz quem já viu ver de novo.
-- * popup_metricas: contagem diária de exibições, cliques, cupons copiados e fechamentos (sem dado pessoal).
-- * obter_popup_site(): pública; só devolve se o módulo Marketing está ligado, o popup está ativo e dentro da agenda.
create table public.popup_site (
  id int primary key default 1 check (id = 1),
  dados jsonb not null default '{}'::jsonb,
  versao int not null default 1,
  atualizado_em timestamptz not null default now()
);
insert into public.popup_site (id) values (1);
alter table public.popup_site enable row level security;
create policy popup_sel on public.popup_site for select to authenticated using ((select public.tem_permissao('config.gerir')));

create table public.popup_metricas (
  dia date not null,
  versao int not null,
  evento text not null check (evento in ('view', 'click', 'cupom', 'close')),
  n int not null default 0,
  primary key (dia, versao, evento)
);
alter table public.popup_metricas enable row level security;
create policy popup_met_sel on public.popup_metricas for select to authenticated using ((select public.tem_permissao('config.gerir')));

create function app_private.popup_site_valida(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare r jsonb := '{}'::jsonb; k text; v text; n int; arr jsonb; it jsonb; ts_i timestamptz; ts_f timestamptz; ativo boolean; lim int;
begin
  if jsonb_typeof(p) <> 'object' then raise exception 'popup_invalido' using errcode = '22023'; end if;
  ativo := coalesce((p ->> 'ativo')::boolean, false);
  r := jsonb_build_object('ativo', ativo);
  -- listas fechadas
  foreach k in array array['tipo', 'formato', 'tema', 'icone', 'botao_acao', 'gatilho', 'frequencia'] loop
    v := coalesce(p ->> k, case k when 'tipo' then 'promocao' when 'formato' then 'modal' when 'tema' then 'ouro' when 'icone' then 'presente'
                                 when 'botao_acao' then 'pedido' when 'gatilho' then 'tempo' else 'sessao' end);
    if (k = 'tipo' and v not in ('promocao', 'aviso', 'novidade', 'cupom'))
       or (k = 'formato' and v not in ('modal', 'faixa', 'canto'))
       or (k = 'tema' and v not in ('ouro', 'roxo', 'fogo', 'verde'))
       or (k = 'icone' and v not in ('presente', 'raio', 'sino', 'estrela', 'caminhao', 'etiqueta', 'nenhum'))
       or (k = 'botao_acao' and v not in ('pedido', 'link', 'cupom', 'fechar', 'nenhum'))
       or (k = 'gatilho' and v not in ('tempo', 'rolagem', 'saida'))
       or (k = 'frequencia' and v not in ('sempre', 'sessao', 'uma_vez', 'dias')) then
      raise exception 'popup_invalido:%', k using errcode = '22023'; end if;
    r := r || jsonb_build_object(k, v);
  end loop;
  -- textos (sem < >; o site mostra tudo como texto puro). O limite vai em variável: um "then" dentro do "if" confunde o PL/pgSQL.
  foreach k in array array['titulo', 'texto', 'selo', 'botao_texto'] loop
    v := btrim(regexp_replace(coalesce(p ->> k, ''), '[\u0000-\u0008\u000B\u000C\u000E-\u001F]', '', 'g'));
    lim := case k when 'titulo' then 60 when 'texto' then 280 when 'selo' then 24 else 28 end;
    if v ~ '[<>]' or char_length(v) > lim then
      raise exception 'popup_invalido:%', k using errcode = '22023'; end if;
    r := r || jsonb_build_object(k, v);
  end loop;
  if ativo and char_length(r ->> 'titulo') < 2 then raise exception 'popup_invalido:titulo' using errcode = '22023'; end if;
  if (r ->> 'botao_acao') <> 'nenhum' and (r ->> 'botao_acao') <> 'fechar' and char_length(r ->> 'botao_texto') < 1 and ativo then
    raise exception 'popup_invalido:botao_texto' using errcode = '22023'; end if;
  -- imagem: https ou arquivo da pasta img/ do próprio site (o Postgres limita repetição a 255)
  v := btrim(coalesce(p ->> 'imagem', ''));
  if v <> '' and v !~ '^https://[^\s"''<>]{3,255}$' and v !~ '^img/[A-Za-z0-9_./-]{3,80}$' then raise exception 'popup_invalido:imagem' using errcode = '22023'; end if;
  r := r || jsonb_build_object('imagem', v);
  -- cupom
  v := upper(btrim(coalesce(p ->> 'cupom', '')));
  if v <> '' and v !~ '^[A-Z0-9_-]{3,20}$' then raise exception 'popup_invalido:cupom' using errcode = '22023'; end if;
  r := r || jsonb_build_object('cupom', v);
  if (r ->> 'botao_acao') = 'cupom' and v = '' and ativo then raise exception 'popup_invalido:cupom_vazio' using errcode = '22023'; end if;
  -- link do botão: https ou página do próprio site
  v := btrim(coalesce(p ->> 'botao_link', ''));
  if v <> '' and v !~ '^https://[^\s"''<>]{3,255}$' and v !~ '^[A-Za-z0-9_./#?=&%-]{1,120}$' then raise exception 'popup_invalido:botao_link' using errcode = '22023'; end if;
  if (r ->> 'botao_acao') = 'link' and v = '' and ativo then raise exception 'popup_invalido:botao_link' using errcode = '22023'; end if;
  r := r || jsonb_build_object('botao_link', v);
  -- gatilho e frequência
  n := coalesce((p ->> 'gatilho_valor')::int, case r ->> 'gatilho' when 'rolagem' then 40 else 5 end);
  if ((r ->> 'gatilho') = 'tempo' and n not between 0 and 120) or ((r ->> 'gatilho') = 'rolagem' and n not between 10 and 90) then
    raise exception 'popup_invalido:gatilho_valor' using errcode = '22023'; end if;
  r := r || jsonb_build_object('gatilho_valor', n);
  n := coalesce((p ->> 'frequencia_dias')::int, 3);
  if n not between 1 and 60 then raise exception 'popup_invalido:frequencia_dias' using errcode = '22023'; end if;
  r := r || jsonb_build_object('frequencia_dias', n);
  -- páginas e aparelhos
  foreach k in array array['locais', 'dispositivos'] loop
    arr := coalesce(p -> k, '[]'::jsonb);
    if jsonb_typeof(arr) <> 'array' then raise exception 'popup_invalido:%', k using errcode = '22023'; end if;
    for it in select * from jsonb_array_elements(arr) loop
      v := it #>> '{}';
      if (k = 'locais' and v not in ('inicio', 'institucional', 'pedido', 'blog', 'politicas')) or (k = 'dispositivos' and v not in ('desktop', 'mobile')) then
        raise exception 'popup_invalido:%', k using errcode = '22023'; end if;
    end loop;
    r := r || jsonb_build_object(k, arr);
  end loop;
  -- agenda: período, dias da semana (0 = domingo) e faixa de horas (horário de Teresina)
  begin
    ts_i := nullif(btrim(coalesce(p ->> 'inicio', '')), '')::timestamptz;
    ts_f := nullif(btrim(coalesce(p ->> 'fim', '')), '')::timestamptz;
  exception when others then raise exception 'popup_invalido:periodo' using errcode = '22023'; end;
  if ts_i is not null and ts_f is not null and ts_f <= ts_i then raise exception 'popup_invalido:periodo' using errcode = '22023'; end if;
  r := r || jsonb_build_object('inicio', ts_i, 'fim', ts_f);
  if coalesce((p ->> 'contagem')::boolean, false) and ts_f is null then raise exception 'popup_invalido:contagem' using errcode = '22023'; end if;
  r := r || jsonb_build_object('contagem', coalesce((p ->> 'contagem')::boolean, false));
  arr := coalesce(p -> 'dias_semana', '[]'::jsonb);
  if jsonb_typeof(arr) <> 'array' then raise exception 'popup_invalido:dias_semana' using errcode = '22023'; end if;
  for it in select * from jsonb_array_elements(arr) loop
    if (it #>> '{}') !~ '^[0-6]$' then raise exception 'popup_invalido:dias_semana' using errcode = '22023'; end if;
  end loop;
  r := r || jsonb_build_object('dias_semana', arr);
  foreach k in array array['hora_ini', 'hora_fim'] loop
    v := btrim(coalesce(p ->> k, ''));
    if v <> '' and v !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'popup_invalido:%', k using errcode = '22023'; end if;
    r := r || jsonb_build_object(k, v);
  end loop;
  if ((r ->> 'hora_ini') = '') <> ((r ->> 'hora_fim') = '') then raise exception 'popup_invalido:horas' using errcode = '22023'; end if;
  return r;
end $$;
revoke all on function app_private.popup_site_valida(jsonb) from public, anon, authenticated;

create function public.admin_salvar_popup_site(p_dados jsonb, p_reiniciar boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.tem_permissao('config.gerir') then raise exception 'nao_autorizado' using errcode = '42501'; end if;
  perform app_private.exige_modulo('marketing');
  update public.popup_site
     set dados = app_private.popup_site_valida(p_dados),
         versao = versao + case when coalesce(p_reiniciar, false) then 1 else 0 end,
         atualizado_em = now()
   where id = 1;
end $$;

-- pública: só devolve se o popup está ativo e dentro da agenda (horário de Teresina)
create function public.obter_popup_site() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d jsonb; v int; agora timestamptz := now(); local_ts timestamp := (now() at time zone 'America/Fortaleza'); hh text; dias jsonb;
begin
  if not public.modulo_ativo('marketing') then return null; end if;
  select dados, versao into d, v from public.popup_site where id = 1;
  if d is null or coalesce((d ->> 'ativo')::boolean, false) is not true then return null; end if;
  if nullif(d ->> 'inicio', '') is not null and agora < (d ->> 'inicio')::timestamptz then return null; end if;
  if nullif(d ->> 'fim', '') is not null and agora >= (d ->> 'fim')::timestamptz then return null; end if;
  dias := coalesce(d -> 'dias_semana', '[]'::jsonb);
  if jsonb_array_length(dias) > 0 and not (dias @> to_jsonb(extract(dow from local_ts)::int)) then return null; end if;
  if coalesce(d ->> 'hora_ini', '') <> '' then
    hh := to_char(local_ts, 'HH24:MI');
    if (d ->> 'hora_ini') <= (d ->> 'hora_fim') then
      if hh < (d ->> 'hora_ini') or hh >= (d ->> 'hora_fim') then return null; end if;
    elsif hh < (d ->> 'hora_ini') and hh >= (d ->> 'hora_fim') then return null; end if;
  end if;
  return (d - 'ativo') || jsonb_build_object('versao', v);
end $$;

-- pública: conta exibição, clique, cupom copiado ou fechamento (só com a versão atual de um popup ativo)
create function public.registrar_popup_evento(p_versao int, p_evento text) returns void
language plpgsql security definer set search_path = '' as $$
declare v int; d jsonb;
begin
  if p_evento not in ('view', 'click', 'cupom', 'close') then return; end if;
  if not public.modulo_ativo('marketing') then return; end if;
  select dados, versao into d, v from public.popup_site where id = 1;
  if d is null or coalesce((d ->> 'ativo')::boolean, false) is not true or v is distinct from p_versao then return; end if;
  insert into public.popup_metricas (dia, versao, evento, n) values ((now() at time zone 'America/Fortaleza')::date, v, p_evento, 1)
  on conflict (dia, versao, evento) do update set n = public.popup_metricas.n + 1;
end $$;

create function public.admin_popup_resultados(p_dias int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v int; dias int := least(greatest(coalesce(p_dias, 30), 1), 365);
begin
  if not public.tem_permissao('config.gerir') then raise exception 'nao_autorizado' using errcode = '42501'; end if;
  perform app_private.exige_modulo('marketing');
  select versao into v from public.popup_site where id = 1;
  return jsonb_build_object(
    'versao', v,
    'totais', coalesce((select jsonb_object_agg(e, n) from (select evento as e, sum(n)::int as n from public.popup_metricas
                         where dia >= (now() at time zone 'America/Fortaleza')::date - (dias - 1) group by evento) t), '{}'::jsonb),
    'dias', coalesce((select jsonb_agg(jsonb_build_object('dia', dia, 'view', vw, 'click', ck, 'cupom', cp, 'close', cl) order by dia)
                      from (select dia, sum(n) filter (where evento = 'view')::int as vw, sum(n) filter (where evento = 'click')::int as ck,
                                   sum(n) filter (where evento = 'cupom')::int as cp, sum(n) filter (where evento = 'close')::int as cl
                              from public.popup_metricas where dia >= (now() at time zone 'America/Fortaleza')::date - (dias - 1) group by dia) x), '[]'::jsonb));
end $$;

revoke all on function public.admin_salvar_popup_site(jsonb, boolean), public.obter_popup_site(), public.registrar_popup_evento(int, text), public.admin_popup_resultados(int) from public, anon;
grant execute on function public.obter_popup_site() to anon, authenticated;
grant execute on function public.registrar_popup_evento(int, text) to anon, authenticated;
grant execute on function public.admin_salvar_popup_site(jsonb, boolean) to authenticated;
grant execute on function public.admin_popup_resultados(int) to authenticated;
