-- Resultados online. Só o servidor (service_role) grava. O público apenas lê.
create table if not exists public.partidas (
  id bigint generated always as identity primary key,
  criada_em timestamptz not null default now(),
  modo text not null check (char_length(modo) <= 20),
  placar int[] not null, vencedor int, motivo text not null default '',
  jogadores jsonb not null, destaque jsonb
);
-- Progresso opcional por usuário autenticado.
create table if not exists public.progresso (
  usuario uuid primary key references auth.users (id) on delete cascade,
  atualizado_em timestamptz not null default now(),
  dados jsonb not null check (pg_column_size(dados) < 65536)
);
alter table public.partidas enable row level security;
alter table public.progresso enable row level security;
create policy "leitura publica" on public.partidas for select using (true);
create policy "dono le" on public.progresso for select using (auth.uid() = usuario);
create policy "dono cria" on public.progresso for insert with check (auth.uid() = usuario);
create policy "dono atualiza" on public.progresso for update using (auth.uid() = usuario) with check (auth.uid() = usuario);
revoke insert, update, delete on public.partidas from anon, authenticated;
