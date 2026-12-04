-- Amigo Secreto de Chocolate: tabelas do projeto Supabase "amigo-secreto".
-- Só a função de borda (service_role) lê e grava; anon/authenticated não têm acesso.

create table public.convites (
  id uuid primary key default gen_random_uuid(),
  token text not null unique check (token ~ '^[A-Za-z0-9]{16,64}$'),
  nome text not null check (char_length(nome) between 1 and 60),
  criado_em timestamptz not null default now()
);

create unique index convites_nome_unico on public.convites (lower(nome));

create table public.respostas (
  convite_id uuid primary key references public.convites (id) on delete cascade,
  opcoes text[] not null default '{}',
  detalhes jsonb not null default '{}'::jsonb check (jsonb_typeof(detalhes) = 'object'),
  observacao text not null default '' check (char_length(observacao) <= 500),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table public.configuracoes (
  chave text primary key,
  valor text not null
);

alter table public.convites enable row level security;
alter table public.respostas enable row level security;
alter table public.configuracoes enable row level security;

revoke all on public.convites, public.respostas, public.configuracoes from anon, authenticated;
grant select, insert, update, delete on public.convites, public.respostas, public.configuracoes to service_role;

-- Chave do anfitrião: o banco guarda só o SHA-256 (em hexadecimal) da chave.
-- Para trocar a chave, gere uma nova (32 letras e números) e grave o hash dela:
--
--   insert into public.configuracoes (chave, valor)
--   values ('anfitriao_hash', encode(sha256(convert_to('<NOVA_CHAVE>', 'UTF8')), 'hex'))
--   on conflict (chave) do update set valor = excluded.valor;
--
-- O link reservado passa a ser  …/amigo-secreto/#/anfitriao/<NOVA_CHAVE>

-- Para zerar tudo depois do Natal:
--   delete from public.convites;   -- as respostas saem junto (on delete cascade)
