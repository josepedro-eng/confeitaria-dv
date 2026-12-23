-- =====================================================================
-- Confeitaria DV - banco de dados (Supabase / PostgreSQL)
-- Rode este arquivo inteiro no SQL Editor do Supabase.
-- Pode rodar mais de uma vez: ele não apaga nada.
-- As tabelas começam com "dv_" para não misturar com os outros projetos.
-- =====================================================================

-- ---------- TABELAS ----------

create table if not exists dv_config (
    id                  int primary key default 1 check (id = 1),
    whatsapp            text not null default '5535999999999',
    instagram           text not null default 'confeitariadv',
    aberto              boolean not null default true,
    taxa_entrega        numeric(10,2) not null default 0 check (taxa_entrega >= 0),
    dias_antecedencia   int not null default 2 check (dias_antecedencia between 0 and 30)
);
insert into dv_config (id) values (1) on conflict (id) do nothing;

create table if not exists dv_categorias (
    id     bigint generated always as identity primary key,
    nome   text not null check (char_length(nome) between 1 and 40),
    ordem  int not null default 0
);

create table if not exists dv_doces (
    id            bigint generated always as identity primary key,
    categoria_id  bigint not null references dv_categorias(id) on delete restrict,
    nome          text not null check (char_length(nome) between 1 and 60),
    descricao     text check (char_length(descricao) <= 240),
    tipo          text not null default 'pronta' check (tipo in ('pronta', 'encomenda')),
    preco         numeric(10,2) not null check (preco > 0),
    opcoes        jsonb not null default '[]'::jsonb,
    foto_url      text,
    foto_caminho  text,
    disponivel    boolean not null default true,
    destaque      boolean not null default false,
    ordem         int not null default 0
);

create table if not exists dv_admins (
    user_id  uuid primary key references auth.users(id) on delete cascade
);

create index if not exists idx_dv_doces_categoria on dv_doces(categoria_id);

-- ---------- QUEM É A DONA ----------

create or replace function dv_eh_dona()
returns boolean
language sql stable security definer set search_path = public
as $$
    select exists (select 1 from dv_admins where user_id = auth.uid());
$$;

-- ---------- PERMISSÕES (RLS) ----------

alter table dv_config     enable row level security;
alter table dv_categorias enable row level security;
alter table dv_doces      enable row level security;
alter table dv_admins     enable row level security;

revoke all on dv_config, dv_categorias, dv_doces, dv_admins from anon, authenticated;
grant select on dv_config, dv_categorias, dv_doces to anon, authenticated;
grant update on dv_config to authenticated;
grant insert, update, delete on dv_categorias, dv_doces to authenticated;
grant select on dv_admins to authenticated;
grant execute on function dv_eh_dona() to anon, authenticated;

drop policy if exists "dv todos veem config" on dv_config;
create policy "dv todos veem config" on dv_config for select using (true);
drop policy if exists "dv dona altera config" on dv_config;
create policy "dv dona altera config" on dv_config for update to authenticated
    using (dv_eh_dona()) with check (dv_eh_dona());

drop policy if exists "dv todos veem categorias" on dv_categorias;
create policy "dv todos veem categorias" on dv_categorias for select using (true);
drop policy if exists "dv dona gerencia categorias" on dv_categorias;
create policy "dv dona gerencia categorias" on dv_categorias for all to authenticated
    using (dv_eh_dona()) with check (dv_eh_dona());

drop policy if exists "dv todos veem doces" on dv_doces;
create policy "dv todos veem doces" on dv_doces for select using (true);
drop policy if exists "dv dona gerencia doces" on dv_doces;
create policy "dv dona gerencia doces" on dv_doces for all to authenticated
    using (dv_eh_dona()) with check (dv_eh_dona());

drop policy if exists "dv cada um ve se e dona" on dv_admins;
create policy "dv cada um ve se e dona" on dv_admins for select to authenticated
    using (user_id = auth.uid());

-- ---------- FOTOS (Storage) ----------

do $$
begin
    if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
        insert into storage.buckets (id, name, public)
        values ('confeitaria', 'confeitaria', true)
        on conflict (id) do nothing;

        drop policy if exists "dv fotos publicas" on storage.objects;
        create policy "dv fotos publicas" on storage.objects
            for select using (bucket_id = 'confeitaria');

        drop policy if exists "dv dona envia fotos" on storage.objects;
        create policy "dv dona envia fotos" on storage.objects
            for insert to authenticated with check (bucket_id = 'confeitaria' and public.dv_eh_dona());

        drop policy if exists "dv dona altera fotos" on storage.objects;
        create policy "dv dona altera fotos" on storage.objects
            for update to authenticated using (bucket_id = 'confeitaria' and public.dv_eh_dona());

        drop policy if exists "dv dona apaga fotos" on storage.objects;
        create policy "dv dona apaga fotos" on storage.objects
            for delete to authenticated using (bucket_id = 'confeitaria' and public.dv_eh_dona());
    end if;
end $$;

-- ---------- DOCES DE EXEMPLO (só entram se estiver tudo vazio) ----------

insert into dv_categorias (nome, ordem)
select v.nome, v.ordem
  from (values ('Bolos', 1), ('Mousses', 2), ('Palha italiana', 3), ('Docinhos', 4)) as v(nome, ordem)
 where not exists (select 1 from dv_categorias);

insert into dv_doces (categoria_id, nome, descricao, tipo, preco, opcoes, destaque, ordem)
select c.id, v.nome, v.descricao, v.tipo, v.preco, v.opcoes::jsonb, v.destaque, v.ordem
  from (values
        ('Bolos', 'Bolo de chocolate', 'Massa fofinha de chocolate com recheio e cobertura de brigadeiro cremoso.',
         'encomenda', 80.00, '[{"nome":"Pequeno (10 fatias)","preco":80},{"nome":"Médio (20 fatias)","preco":130},{"nome":"Grande (30 fatias)","preco":180}]', true, 1),
        ('Bolos', 'Fatia de bolo de chocolate', 'Fatia generosa do nosso bolo de chocolate com brigadeiro.',
         'pronta', 12.00, '[]', false, 2),
        ('Mousses', 'Mousse de chocolate', 'Mousse aerado de chocolate meio amargo, no potinho de 200 ml.',
         'pronta', 10.00, '[]', true, 1),
        ('Mousses', 'Mousse de maracujá', 'Mousse leve de maracujá com calda da fruta, no potinho de 200 ml.',
         'pronta', 10.00, '[]', false, 2),
        ('Palha italiana', 'Palha italiana', 'Brigadeiro com biscoito, cortado em quadradinhos e passado no açúcar.',
         'pronta', 6.00, '[{"nome":"Unidade","preco":6},{"nome":"Caixa com 6","preco":32}]', true, 1),
        ('Docinhos', 'Brigadeiros gourmet', 'Brigadeiros de chocolate belga para festas e presentes.',
         'encomenda', 45.00, '[{"nome":"Cento","preco":180},{"nome":"Meio cento","preco":95},{"nome":"Caixa com 12","preco":45}]', false, 1)
       ) as v(categoria, nome, descricao, tipo, preco, opcoes, destaque, ordem)
  join dv_categorias c on c.nome = v.categoria
 where not exists (select 1 from dv_doces);

-- =====================================================================
-- PEDIDOS
-- =====================================================================

create table if not exists dv_pedidos (
    id              bigint generated always as identity primary key,
    criado_em       timestamptz not null default now(),
    nome            text not null check (char_length(nome) between 2 and 60),
    telefone        text not null check (telefone ~ '^[0-9]{10,13}$'),
    recebimento     text not null check (recebimento in ('entrega', 'retirada')),
    endereco        jsonb,
    data_encomenda  date,
    pagamento       text not null check (pagamento in ('Pix', 'Dinheiro', 'Cartão')),
    observacao      text check (char_length(observacao) <= 200),
    subtotal        numeric(10,2) not null default 0,
    taxa            numeric(10,2) not null default 0,
    total           numeric(10,2) not null default 0,
    status          text not null default 'novo'
                    check (status in ('novo', 'confirmado', 'preparando', 'pronto', 'saiu', 'entregue', 'recusado'))
);

create table if not exists dv_itens_pedido (
    id          bigint generated always as identity primary key,
    pedido_id   bigint not null references dv_pedidos(id) on delete cascade,
    doce_id     bigint references dv_doces(id) on delete set null,
    nome        text not null,
    tipo        text not null,
    preco       numeric(10,2) not null,
    quantidade  int not null check (quantidade between 1 and 99)
);

create index if not exists idx_dv_itens_pedido on dv_itens_pedido(pedido_id);

alter table dv_pedidos      enable row level security;
alter table dv_itens_pedido enable row level security;

revoke all on dv_pedidos, dv_itens_pedido from anon, authenticated;
grant select on dv_pedidos, dv_itens_pedido to authenticated;
grant update (status) on dv_pedidos to authenticated;

drop policy if exists "dv dona ve pedidos" on dv_pedidos;
create policy "dv dona ve pedidos" on dv_pedidos for select to authenticated using (dv_eh_dona());
drop policy if exists "dv dona muda status" on dv_pedidos;
create policy "dv dona muda status" on dv_pedidos for update to authenticated
    using (dv_eh_dona()) with check (dv_eh_dona());
drop policy if exists "dv dona ve itens" on dv_itens_pedido;
create policy "dv dona ve itens" on dv_itens_pedido for select to authenticated using (dv_eh_dona());

-- O cliente só cria pedido por esta função: os preços vêm do banco, não do navegador.
create or replace function dv_criar_pedido(dados jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
    cfg          dv_config;
    doce         dv_doces;
    item         jsonb;
    v_id         bigint;
    v_tel        text := regexp_replace(coalesce(dados->>'telefone', ''), '\D', '', 'g');
    v_nome       text := btrim(coalesce(dados->>'nome', ''));
    v_rec        text := dados->>'recebimento';
    v_pag        text := dados->>'pagamento';
    v_obs        text := nullif(btrim(coalesce(dados->>'observacao', '')), '');
    v_end        jsonb;
    v_data       date;
    v_hoje       date := (now() at time zone 'America/Sao_Paulo')::date;
    v_qtd        int;
    v_idx        int;
    v_preco      numeric;
    v_item_nome  text;
    v_sub        numeric := 0;
    v_taxa       numeric := 0;
    v_encomenda  boolean := false;
begin
    select * into cfg from dv_config where id = 1;
    if not cfg.aberto then raise exception 'No momento não estamos recebendo pedidos.'; end if;
    if char_length(v_nome) not between 2 and 60 then raise exception 'Informe seu nome.'; end if;
    if v_tel !~ '^[0-9]{10,13}$' then raise exception 'Informe um telefone com DDD.'; end if;
    if v_rec is null or v_rec not in ('entrega', 'retirada') then raise exception 'Escolha entrega ou retirada.'; end if;
    if v_pag is null or v_pag not in ('Pix', 'Dinheiro', 'Cartão') then raise exception 'Escolha a forma de pagamento.'; end if;
    if v_obs is not null and char_length(v_obs) > 200 then raise exception 'A observação está muito longa.'; end if;
    if jsonb_typeof(dados->'itens') is distinct from 'array'
       or jsonb_array_length(dados->'itens') not between 1 and 30 then
        raise exception 'Seu pedido está vazio.';
    end if;

    if v_rec = 'entrega' then
        v_end := jsonb_build_object(
            'cep',         left(btrim(coalesce(dados->'endereco'->>'cep', '')), 9),
            'rua',         left(btrim(coalesce(dados->'endereco'->>'rua', '')), 100),
            'numero',      left(btrim(coalesce(dados->'endereco'->>'numero', '')), 10),
            'complemento', left(btrim(coalesce(dados->'endereco'->>'complemento', '')), 60),
            'bairro',      left(btrim(coalesce(dados->'endereco'->>'bairro', '')), 60),
            'cidade',      left(btrim(coalesce(dados->'endereco'->>'cidade', '')), 60),
            'referencia',  left(btrim(coalesce(dados->'endereco'->>'referencia', '')), 100)
        );
        if char_length(v_end->>'rua') < 3 or v_end->>'numero' = '' or char_length(v_end->>'bairro') < 2 then
            raise exception 'Preencha o endereço de entrega.';
        end if;
        v_taxa := cfg.taxa_entrega;
    end if;

    insert into dv_pedidos (nome, telefone, recebimento, endereco, pagamento, observacao)
    values (v_nome, v_tel, v_rec, v_end, v_pag, v_obs)
    returning id into v_id;

    for item in select * from jsonb_array_elements(dados->'itens') loop
        v_qtd := coalesce((item->>'qtd')::int, 0);
        if v_qtd not between 1 and 99 then raise exception 'Quantidade inválida.'; end if;

        select * into doce from dv_doces where id = (item->>'doce_id')::bigint and disponivel;
        if not found then
            raise exception 'Algum doce do seu pedido não está mais disponível. Atualize a página.';
        end if;

        if jsonb_array_length(doce.opcoes) > 0 then
            v_idx := (item->>'opcao')::int;
            if v_idx is null or v_idx < 0 or v_idx >= jsonb_array_length(doce.opcoes) then
                raise exception 'Os preços mudaram. Atualize a página e monte o pedido de novo.';
            end if;
            v_preco := (doce.opcoes->v_idx->>'preco')::numeric;
            v_item_nome := doce.nome || ' - ' || (doce.opcoes->v_idx->>'nome');
        else
            v_preco := doce.preco;
            v_item_nome := doce.nome;
        end if;

        if doce.tipo = 'encomenda' then v_encomenda := true; end if;
        v_sub := v_sub + v_preco * v_qtd;

        insert into dv_itens_pedido (pedido_id, doce_id, nome, tipo, preco, quantidade)
        values (v_id, doce.id, v_item_nome, doce.tipo, v_preco, v_qtd);
    end loop;

    if v_encomenda then
        v_data := (dados->>'data')::date;
        if v_data is null or v_data < v_hoje + cfg.dias_antecedencia then
            raise exception 'As encomendas precisam de pelo menos % dia(s) de antecedência.', cfg.dias_antecedencia;
        end if;
    end if;

    update dv_pedidos
       set subtotal = v_sub, taxa = v_taxa, total = v_sub + v_taxa, data_encomenda = v_data
     where id = v_id;

    return jsonb_build_object('id', v_id, 'subtotal', v_sub, 'taxa', v_taxa, 'total', v_sub + v_taxa);
end;
$$;

grant execute on function dv_criar_pedido(jsonb) to anon, authenticated;

-- Pedido novo aparece no painel na hora
do $$
begin
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables
                        where pubname = 'supabase_realtime' and tablename = 'dv_pedidos') then
        alter publication supabase_realtime add table dv_pedidos;
    end if;
end $$;
