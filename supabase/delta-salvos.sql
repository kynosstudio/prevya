-- PREVYA — delta: posts salvos (botão salvar do card).
-- Rodar no SQL Editor do projeto prevya. Idempotente.
-- O mesmo bloco já está no schema.sql completo.

create table if not exists public.prevya_salvos (
  user_id uuid not null references public.prevya_perfis(user_id) on delete cascade,
  post_id uuid not null references public.prevya_posts(id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists prevya_salvos_user_idx
  on public.prevya_salvos (user_id, criado_em desc);

alter table public.prevya_salvos enable row level security;

drop policy if exists "prevya salvos dono le" on public.prevya_salvos;
create policy "prevya salvos dono le" on public.prevya_salvos
  for select to authenticated using (user_id = auth.uid() or public.prevya_eh_admin());
drop policy if exists "prevya salvos dono salva" on public.prevya_salvos;
create policy "prevya salvos dono salva" on public.prevya_salvos
  for insert to authenticated
  with check (user_id = auth.uid() and exists (
    select 1 from public.prevya_posts p
    where p.id = post_id and p.status = 'ativo' and p.expira_em > now()));
drop policy if exists "prevya salvos dono remove" on public.prevya_salvos;
create policy "prevya salvos dono remove" on public.prevya_salvos
  for delete to authenticated using (user_id = auth.uid() or public.prevya_eh_admin());

-- Sem grant o PostgREST devolve 401 mesmo com policy certa.
grant select, insert, delete on public.prevya_salvos to authenticated;
