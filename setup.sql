-- =====================================================================
-- ForgeMenu - banco de dados (Supabase / PostgreSQL)
-- Autor: Lucas da Conceição
-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em RUN.
-- Pode rodar mais de uma vez sem problema.
-- Todas as tabelas usam o prefixo fm_ e não colidem com outros projetos.
-- =====================================================================

-- ---------- TABELAS ----------
create table if not exists public.fm_negocios (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome            text not null,
  slug            text not null unique,
  descricao       text default '',
  whatsapp        text,
  cor             text not null default '#ff6a2b',
  logo_url        text default '',
  endereco        text default '',
  cidade          text default '',
  aberto          boolean not null default true,
  taxa_entrega    numeric(10,2) not null default 0 check (taxa_entrega >= 0),
  pedido_minimo   numeric(10,2) not null default 0 check (pedido_minimo >= 0),
  aceita_mesa     boolean not null default true,
  aceita_retirada boolean not null default true,
  aceita_entrega  boolean not null default true,
  pix_chave       text default '',
  tempo_estimado  text default '30 a 45 min',
  criado_em       timestamptz not null default now()
);

create table if not exists public.fm_categorias (
  id          uuid primary key default gen_random_uuid(),
  negocio_id  uuid not null references public.fm_negocios(id) on delete cascade,
  nome        text not null,
  ordem       int  not null default 0
);

create table if not exists public.fm_itens (
  id            uuid primary key default gen_random_uuid(),
  negocio_id    uuid not null references public.fm_negocios(id) on delete cascade,
  categoria_id  uuid references public.fm_categorias(id) on delete cascade,
  nome          text not null,
  descricao     text default '',
  preco         numeric(10,2) not null check (preco >= 0),
  imagem_url    text default '',
  emoji         text default '🍽️',
  disponivel    boolean not null default true,
  destaque      boolean not null default false,
  ordem         int not null default 0,
  adicionais    jsonb not null default '[]'::jsonb
);

create table if not exists public.fm_pedidos (
  id                uuid primary key default gen_random_uuid(),
  negocio_id        uuid not null references public.fm_negocios(id) on delete cascade,
  numero            int  not null,
  token             text not null,
  cliente_nome      text not null,
  cliente_telefone  text not null,
  tipo              text not null check (tipo in ('mesa','retirada','entrega')),
  mesa              text default '',
  endereco          text default '',
  pagamento         text not null check (pagamento in ('pix','cartao','dinheiro')),
  troco_para        numeric(10,2),
  observacao        text default '',
  itens             jsonb not null,
  subtotal          numeric(10,2) not null,
  taxa              numeric(10,2) not null default 0,
  total             numeric(10,2) not null,
  status            text not null default 'novo' check (status in ('novo','preparando','pronto','saiu','entregue','cancelado')),
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  unique (negocio_id, numero)
);

create index if not exists idx_fm_itens_neg      on public.fm_itens (negocio_id);
create index if not exists idx_fm_cat_neg        on public.fm_categorias (negocio_id);
create index if not exists idx_fm_pedidos_neg    on public.fm_pedidos (negocio_id, criado_em desc);

-- atualiza a data da última mudança do pedido
create or replace function public.fm_toca_pedido()
returns trigger language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;
drop trigger if exists fm_pedido_atualizado on public.fm_pedidos;
create trigger fm_pedido_atualizado before update on public.fm_pedidos
  for each row execute function public.fm_toca_pedido();

-- ---------- FUNÇÃO AUXILIAR ----------
create or replace function public.fm_eh_dono(p_negocio uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.fm_negocios where id = p_negocio and owner_id = auth.uid());
$$;

-- ---------- CRIAR PEDIDO (o preço é SEMPRE recalculado aqui no servidor) ----------
create or replace function public.fm_criar_pedido(
  p_negocio   uuid,
  p_nome      text,
  p_telefone  text,
  p_tipo      text,
  p_mesa      text,
  p_endereco  text,
  p_pagamento text,
  p_troco     numeric,
  p_obs       text,
  p_itens     jsonb
)
returns json
language plpgsql security definer
set search_path = public
as $$
declare
  n        public.fm_negocios;
  linha    jsonb;
  it       public.fm_itens;
  nome_ad  text;
  ad       jsonb;
  ads      jsonb;
  extra    numeric;
  qtd      int;
  total_l  numeric;
  sub      numeric := 0;
  taxa_v   numeric := 0;
  lista    jsonb := '[]'::jsonb;
  tel      text;
  num      int;
  novo_id  uuid;
  tok      text;
  total_p  numeric;
begin
  select * into n from public.fm_negocios where id = p_negocio;
  if not found then raise exception 'Estabelecimento não encontrado.'; end if;
  if not n.aberto then raise exception 'O estabelecimento está fechado no momento.'; end if;

  if length(trim(coalesce(p_nome, ''))) < 2 then raise exception 'Informe o seu nome.'; end if;
  tel := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  if length(tel) < 10 then raise exception 'Informe um telefone válido com DDD.'; end if;
  if length(tel) <= 11 then tel := '55' || tel; end if;

  if p_tipo not in ('mesa', 'retirada', 'entrega') then raise exception 'Escolha como quer receber o pedido.'; end if;
  if p_tipo = 'mesa'     and not n.aceita_mesa     then raise exception 'Este tipo de pedido não está disponível.'; end if;
  if p_tipo = 'retirada' and not n.aceita_retirada then raise exception 'Este tipo de pedido não está disponível.'; end if;
  if p_tipo = 'entrega'  and not n.aceita_entrega  then raise exception 'Este tipo de pedido não está disponível.'; end if;
  if p_tipo = 'mesa'    and length(trim(coalesce(p_mesa, ''))) = 0 then raise exception 'Informe o número da mesa.'; end if;
  if p_tipo = 'entrega' and length(trim(coalesce(p_endereco, ''))) < 6 then raise exception 'Informe o endereço de entrega.'; end if;
  if p_pagamento not in ('pix', 'cartao', 'dinheiro') then raise exception 'Escolha a forma de pagamento.'; end if;

  if p_itens is null or jsonb_typeof(p_itens) <> 'array'
     or jsonb_array_length(p_itens) = 0 or jsonb_array_length(p_itens) > 60 then
    raise exception 'A sacola está vazia.';
  end if;

  -- limite simples contra abuso: 5 pedidos por telefone a cada 10 minutos
  if (select count(*) from public.fm_pedidos
       where negocio_id = p_negocio and cliente_telefone = tel
         and criado_em > now() - interval '10 minutes') >= 5 then
    raise exception 'Muitos pedidos em sequência. Aguarde alguns minutos.';
  end if;

  for linha in select value from jsonb_array_elements(p_itens) loop
    select * into it from public.fm_itens
      where id = (linha->>'item_id')::uuid and negocio_id = p_negocio;
    if not found or not it.disponivel then raise exception 'Um dos itens não está mais disponível.'; end if;

    qtd := greatest(1, least(50, coalesce((linha->>'qtd')::int, 1)));
    ads := '[]'::jsonb; extra := 0;
    for nome_ad in select jsonb_array_elements_text(coalesce(linha->'adicionais', '[]'::jsonb)) loop
      select value into ad from jsonb_array_elements(it.adicionais) where value->>'nome' = nome_ad limit 1;
      if ad is not null then
        ads := ads || jsonb_build_array(ad);
        extra := extra + coalesce((ad->>'preco')::numeric, 0);
      end if;
      ad := null;
    end loop;

    total_l := (it.preco + extra) * qtd;
    sub := sub + total_l;
    lista := lista || jsonb_build_array(jsonb_build_object(
      'item_id', it.id, 'nome', it.nome, 'qtd', qtd, 'preco_unit', it.preco,
      'adicionais', ads, 'obs', left(coalesce(linha->>'obs', ''), 200), 'total', total_l));
  end loop;

  if sub < n.pedido_minimo then
    raise exception 'O pedido mínimo é R$ %.', to_char(n.pedido_minimo, 'FM999G990D00');
  end if;
  if p_tipo = 'entrega' then taxa_v := n.taxa_entrega; end if;
  total_p := sub + taxa_v;
  if p_pagamento = 'dinheiro' and p_troco is not null and p_troco < total_p then
    raise exception 'O valor para troco é menor que o total.';
  end if;

  -- numeração sequencial por estabelecimento, sem duplicar em pedidos simultâneos
  perform pg_advisory_xact_lock(hashtext(p_negocio::text));
  select coalesce(max(numero), 0) + 1 into num from public.fm_pedidos where negocio_id = p_negocio;
  tok := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  insert into public.fm_pedidos (negocio_id, numero, token, cliente_nome, cliente_telefone, tipo, mesa, endereco,
                                 pagamento, troco_para, observacao, itens, subtotal, taxa, total)
  values (p_negocio, num, tok, left(trim(p_nome), 80), tel, p_tipo,
          case when p_tipo = 'mesa' then left(trim(p_mesa), 10) else '' end,
          case when p_tipo = 'entrega' then left(trim(p_endereco), 200) else '' end,
          p_pagamento, case when p_pagamento = 'dinheiro' then p_troco else null end,
          left(coalesce(p_obs, ''), 300), lista, sub, taxa_v, total_p)
  returning id into novo_id;

  return json_build_object('id', novo_id, 'numero', num, 'token', tok, 'subtotal', sub, 'taxa', taxa_v, 'total', total_p);
end;
$$;

-- ---------- ACOMPANHAR PEDIDO (só quem tem o token vê o status) ----------
create or replace function public.fm_status_pedido(p_id uuid, p_token text)
returns json
language plpgsql stable security definer
set search_path = public
as $$
declare r public.fm_pedidos;
begin
  select * into r from public.fm_pedidos where id = p_id and token = p_token;
  if not found then return null; end if;
  return json_build_object('numero', r.numero, 'status', r.status, 'total', r.total, 'tipo', r.tipo,
                           'atualizado_em', r.atualizado_em, 'criado_em', r.criado_em);
end;
$$;

grant execute on function public.fm_criar_pedido(uuid, text, text, text, text, text, text, numeric, text, jsonb) to anon, authenticated;
grant execute on function public.fm_status_pedido(uuid, text) to anon, authenticated;

-- ---------- SEGURANÇA (RLS) ----------
alter table public.fm_negocios   enable row level security;
alter table public.fm_categorias enable row level security;
alter table public.fm_itens      enable row level security;
alter table public.fm_pedidos    enable row level security;

-- negócio: o cardápio é público; só o dono altera
drop policy if exists fm_neg_select on public.fm_negocios;
create policy fm_neg_select on public.fm_negocios for select using (true);
drop policy if exists fm_neg_insert on public.fm_negocios;
create policy fm_neg_insert on public.fm_negocios for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists fm_neg_update on public.fm_negocios;
create policy fm_neg_update on public.fm_negocios for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists fm_neg_delete on public.fm_negocios;
create policy fm_neg_delete on public.fm_negocios for delete to authenticated using (owner_id = auth.uid());

-- categorias e itens: qualquer um lê; só o dono escreve
drop policy if exists fm_cat_select on public.fm_categorias;
create policy fm_cat_select on public.fm_categorias for select using (true);
drop policy if exists fm_cat_dono on public.fm_categorias;
create policy fm_cat_dono on public.fm_categorias for all to authenticated
  using (public.fm_eh_dono(negocio_id)) with check (public.fm_eh_dono(negocio_id));

drop policy if exists fm_itens_select on public.fm_itens;
create policy fm_itens_select on public.fm_itens for select using (true);
drop policy if exists fm_itens_dono on public.fm_itens;
create policy fm_itens_dono on public.fm_itens for all to authenticated
  using (public.fm_eh_dono(negocio_id)) with check (public.fm_eh_dono(negocio_id));

-- pedidos: ninguém insere direto (só pela função acima); o dono vê e atualiza os dele
drop policy if exists fm_ped_select on public.fm_pedidos;
create policy fm_ped_select on public.fm_pedidos for select to authenticated using (public.fm_eh_dono(negocio_id));
drop policy if exists fm_ped_update on public.fm_pedidos;
create policy fm_ped_update on public.fm_pedidos for update to authenticated
  using (public.fm_eh_dono(negocio_id)) with check (public.fm_eh_dono(negocio_id));

-- ---------- TEMPO REAL ----------
do $$
begin
  alter publication supabase_realtime add table public.fm_pedidos;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- ---------- IMAGENS DOS PRODUTOS (Storage) ----------
insert into storage.buckets (id, name, public)
values ('cardapio', 'cardapio', true)
on conflict (id) do nothing;

drop policy if exists fm_img_leitura on storage.objects;
create policy fm_img_leitura on storage.objects for select using (bucket_id = 'cardapio');

drop policy if exists fm_img_envio on storage.objects;
create policy fm_img_envio on storage.objects for insert to authenticated
  with check (bucket_id = 'cardapio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists fm_img_troca on storage.objects;
create policy fm_img_troca on storage.objects for update to authenticated
  using (bucket_id = 'cardapio' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists fm_img_exclusao on storage.objects;
create policy fm_img_exclusao on storage.objects for delete to authenticated
  using (bucket_id = 'cardapio' and (storage.foldername(name))[1] = auth.uid()::text);
