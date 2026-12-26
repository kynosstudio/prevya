-- PREVYA — schema completo (projeto Supabase NOVO, separado do Drop)
-- Rode no SQL Editor do projeto novo. Idempotente.
-- Auth: e-mail + senha SEM confirmação de e-mail (desligar "Confirm email"
-- em Authentication > Providers > Email; cadastro entra direto).
--
-- Etapas: 1) perfis/funções/feed  2) posts 60/30 + voto/curtir/salvar/
--         comentário/seguir/notificações (layout Instagram)
--         4) admin/moderação/denúncias
-- O schema já nasce inteiro; a interface liga etapa por etapa.
-- Publishable key no site é pública; quem protege é RLS + grants abaixo.

-- ---------------------------------------------------------------- perfis
create table if not exists public.prevya_perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  usuario text not null check (usuario ~ '^[a-z0-9_]{3,20}$'),
  nome text not null check (char_length(trim(nome)) between 1 and 60),
  funcao text not null default 'curioso'
    check (funcao in ('artista','beatmaker','produtor','engenheiro_mix','curioso')),
  bio text not null default '' check (char_length(bio) <= 160),
  foto_url text not null default '',
  eh_admin boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists prevya_perfis_usuario_unico
  on public.prevya_perfis (lower(usuario));

create or replace function public.prevya_eh_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.prevya_perfis p
                 where p.user_id = auth.uid() and p.eh_admin);
$$;

-- Perfil nasce junto com a conta Auth, a partir dos dados do cadastro.
create or replace function public.prevya_criar_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_usuario text;
  v_funcao text;
begin
  v_usuario := lower(coalesce(new.raw_user_meta_data->>'usuario', ''));
  if v_usuario !~ '^[a-z0-9_]{3,20}$' then
    v_usuario := regexp_replace(lower(split_part(coalesce(new.email,'user'),'@',1)),
                                '[^a-z0-9_]', '_', 'g');
    v_usuario := substr(v_usuario, 1, 14);
    if char_length(v_usuario) < 3 then v_usuario := 'user_' || v_usuario; end if;
  end if;
  v_funcao := coalesce(new.raw_user_meta_data->>'funcao', 'curioso');
  if v_funcao not in ('artista','beatmaker','produtor','engenheiro_mix','curioso') then
    v_funcao := 'curioso';
  end if;
  begin
    insert into public.prevya_perfis (user_id, usuario, nome, funcao)
    values (new.id, v_usuario,
            coalesce(nullif(trim(new.raw_user_meta_data->>'nome'), ''),
                     split_part(coalesce(new.email,'Alguém'),'@',1)),
            v_funcao)
    on conflict (user_id) do nothing;
  exception when unique_violation then
    -- @ já tomado numa corrida: nasce com sufixo, dono troca depois se quiser
    insert into public.prevya_perfis (user_id, usuario, nome, funcao)
    values (new.id,
            substr(v_usuario, 1, 13) || '_' || substr(md5(new.id::text), 1, 6),
            coalesce(nullif(trim(new.raw_user_meta_data->>'nome'), ''), 'Alguém'),
            v_funcao)
    on conflict (user_id) do nothing;
  end;
  return new;
end $$;

drop trigger if exists prevya_ao_criar_usuario on auth.users;
create trigger prevya_ao_criar_usuario after insert on auth.users
  for each row execute function public.prevya_criar_perfil();

-- Ninguém vira admin sozinho: eh_admin só muda por admin ou pelo SQL Editor.
create or replace function public.prevya_proteger_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.eh_admin is distinct from old.eh_admin
     and auth.uid() is not null and not public.prevya_eh_admin() then
    raise exception 'eh_admin só pode ser alterado pelo admin';
  end if;
  if new.user_id is distinct from old.user_id
     or new.criado_em is distinct from old.criado_em then
    raise exception 'user_id e criado_em são imutáveis';
  end if;
  new.atualizado_em := now();
  return new;
end $$;

drop trigger if exists prevya_perfis_proteger on public.prevya_perfis;
create trigger prevya_perfis_proteger before update on public.prevya_perfis
  for each row execute function public.prevya_proteger_perfil();

-- ------------------------------------------------------- seguidores (et.3)
create table if not exists public.prevya_seguidores (
  seguidor_id uuid not null references public.prevya_perfis(user_id) on delete cascade,
  seguido_id  uuid not null references public.prevya_perfis(user_id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (seguidor_id, seguido_id),
  check (seguidor_id <> seguido_id)
);

-- ------------------------------------------------------------ posts (et.2)
create table if not exists public.prevya_posts (
  id uuid primary key default gen_random_uuid(),
  autor_id uuid not null references public.prevya_perfis(user_id) on delete cascade,
  tipo text not null check (tipo in ('musica','texto')),
  titulo text not null default '' check (char_length(titulo) <= 120),
  estilo text not null default '' check (char_length(estilo) <= 40),
  descricao text not null default '' check (char_length(descricao) <= 500),
  letra text not null default '',
  audio_url text not null default '',
  capa_url text not null default '',
  duracao_seg integer check (duracao_seg is null or duracao_seg > 0),
  status text not null default 'ativo'
    check (status in ('ativo','removido_admin','apagado_autor')),
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default now(),
  editado_em timestamptz
);
create index if not exists prevya_posts_feed_idx
  on public.prevya_posts (status, expira_em, criado_em desc);
create index if not exists prevya_posts_autor_idx
  on public.prevya_posts (autor_id, criado_em desc);

-- Anterioridade: criado_em é o relógio do servidor e não muda nunca;
-- validade 60 dias (música) / 30 dias (texto) sai daqui, não do cliente.
create or replace function public.prevya_post_nascer()
returns trigger language plpgsql as $$
begin
  new.criado_em := now();
  new.expira_em := now() + case when new.tipo = 'musica'
                                then interval '60 days' else interval '30 days' end;
  new.editado_em := null;
  return new;
end $$;

drop trigger if exists prevya_posts_nascer on public.prevya_posts;
create trigger prevya_posts_nascer before insert on public.prevya_posts
  for each row execute function public.prevya_post_nascer();

create or replace function public.prevya_post_proteger()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.criado_em is distinct from old.criado_em
     or new.expira_em is distinct from old.expira_em
     or new.autor_id is distinct from old.autor_id
     or new.tipo is distinct from old.tipo then
    raise exception 'criado_em, expira_em, autor e tipo são imutáveis';
  end if;
  new.editado_em := now();
  return new;
end $$;

drop trigger if exists prevya_posts_proteger on public.prevya_posts;
create trigger prevya_posts_proteger before update on public.prevya_posts
  for each row execute function public.prevya_post_proteger();

-- ------------------------------------------- voto/curtida/comentário (et.3)
create table if not exists public.prevya_votos (
  post_id uuid not null references public.prevya_posts(id) on delete cascade,
  user_id uuid not null references public.prevya_perfis(user_id) on delete cascade,
  voto smallint not null check (voto in (1,-1)),
  criado_em timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.prevya_curtidas (
  post_id uuid not null references public.prevya_posts(id) on delete cascade,
  user_id uuid not null references public.prevya_perfis(user_id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.prevya_comentarios (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.prevya_posts(id) on delete cascade,
  autor_id uuid not null references public.prevya_perfis(user_id) on delete cascade,
  texto text not null check (char_length(trim(texto)) between 1 and 280),
  status text not null default 'visivel' check (status in ('visivel','removido')),
  criado_em timestamptz not null default now()
);
create index if not exists prevya_comentarios_post_idx
  on public.prevya_comentarios (post_id, status, criado_em);

-- ------------------------------------------------------- denúncias (et.4)
create table if not exists public.prevya_denuncias (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references public.prevya_posts(id) on delete cascade,
  comentario_id uuid references public.prevya_comentarios(id) on delete cascade,
  denunciante_id uuid not null references public.prevya_perfis(user_id) on delete cascade,
  motivo text not null check (char_length(trim(motivo)) between 3 and 500),
  status text not null default 'pendente' check (status in ('pendente','resolvida')),
  criado_em timestamptz not null default now(),
  check (post_id is not null or comentario_id is not null)
);


-- ------------------------------------------------------- salvos (et.2)
-- Botão salvar do card; lista só do dono (aba Salvos no próprio perfil).
create table if not exists public.prevya_salvos (
  user_id uuid not null references public.prevya_perfis(user_id) on delete cascade,
  post_id uuid not null references public.prevya_posts(id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists prevya_salvos_user_idx
  on public.prevya_salvos (user_id, criado_em desc);

-- Contadores do post sem expor quem votou (security definer).
create or replace function public.prevya_contadores_post(p_post uuid)
returns table (positivos bigint, negativos bigint, curtidas bigint, comentarios bigint)
language sql stable security definer set search_path = public as $$
  select
    (select count(*) from public.prevya_votos v where v.post_id = p_post and v.voto = 1),
    (select count(*) from public.prevya_votos v where v.post_id = p_post and v.voto = -1),
    (select count(*) from public.prevya_curtidas c where c.post_id = p_post),
    (select count(*) from public.prevya_comentarios m
      where m.post_id = p_post and m.status = 'visivel');
$$;
revoke all on function public.prevya_contadores_post(uuid) from public;
grant execute on function public.prevya_contadores_post(uuid) to anon, authenticated;
grant execute on function public.prevya_eh_admin() to anon, authenticated;


-- ------------------------------------------------- notificações (et.3)
-- Nasce só dos triggers abaixo (security definer): ninguém insere direto.
-- Os triggers só disparam quando seguir/curtir/votar/comentar ligarem.
create table if not exists public.prevya_notificacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.prevya_perfis(user_id) on delete cascade,
  ator_id uuid not null references public.prevya_perfis(user_id) on delete cascade,
  tipo text not null check (tipo in ('seguir','curtida','voto','comentario')),
  post_id uuid references public.prevya_posts(id) on delete cascade,
  lida boolean not null default false,
  criado_em timestamptz not null default now(),
  check (user_id <> ator_id)
);
create index if not exists prevya_notificacoes_user_idx
  on public.prevya_notificacoes (user_id, lida, criado_em desc);

create or replace function public.prevya_notificar_seguir()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.prevya_notificacoes (user_id, ator_id, tipo)
  values (new.seguido_id, new.seguidor_id, 'seguir');
  return new;
end $$;

drop trigger if exists prevya_notif_seguir on public.prevya_seguidores;
create trigger prevya_notif_seguir after insert on public.prevya_seguidores
  for each row execute function public.prevya_notificar_seguir();

create or replace function public.prevya_notificar_post()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_autor uuid;
  v_tipo text;
begin
  select autor_id into v_autor from public.prevya_posts where id = new.post_id;
  if v_autor is null or v_autor = new.user_id then return new; end if;
  v_tipo := case TG_TABLE_NAME
              when 'prevya_curtidas' then 'curtida'
              when 'prevya_votos' then 'voto'
              else 'comentario' end;
  insert into public.prevya_notificacoes (user_id, ator_id, tipo, post_id)
  values (v_autor, new.user_id, v_tipo, new.post_id);
  return new;
end $$;

-- Comentário usa autor_id, não user_id: função própria com a mesma regra.
create or replace function public.prevya_notificar_comentario()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_autor uuid;
begin
  select autor_id into v_autor from public.prevya_posts where id = new.post_id;
  if v_autor is null or v_autor = new.autor_id then return new; end if;
  insert into public.prevya_notificacoes (user_id, ator_id, tipo, post_id)
  values (v_autor, new.autor_id, 'comentario', new.post_id);
  return new;
end $$;

drop trigger if exists prevya_notif_curtida on public.prevya_curtidas;
create trigger prevya_notif_curtida after insert on public.prevya_curtidas
  for each row execute function public.prevya_notificar_post();
drop trigger if exists prevya_notif_voto on public.prevya_votos;
create trigger prevya_notif_voto after insert on public.prevya_votos
  for each row execute function public.prevya_notificar_post();
drop trigger if exists prevya_notif_comentario on public.prevya_comentarios;
create trigger prevya_notif_comentario after insert on public.prevya_comentarios
  for each row execute function public.prevya_notificar_comentario();

-- ------------------------------------------------------------------- RLS
alter table public.prevya_perfis enable row level security;
alter table public.prevya_seguidores enable row level security;
alter table public.prevya_posts enable row level security;
alter table public.prevya_votos enable row level security;
alter table public.prevya_curtidas enable row level security;
alter table public.prevya_comentarios enable row level security;
alter table public.prevya_denuncias enable row level security;
alter table public.prevya_notificacoes enable row level security;
alter table public.prevya_salvos enable row level security;

drop policy if exists "prevya perfis leitura publica" on public.prevya_perfis;
create policy "prevya perfis leitura publica" on public.prevya_perfis
  for select to anon, authenticated using (true);
drop policy if exists "prevya perfis dono edita" on public.prevya_perfis;
create policy "prevya perfis dono edita" on public.prevya_perfis
  for update to authenticated
  using (user_id = auth.uid() or public.prevya_eh_admin())
  with check (user_id = auth.uid() or public.prevya_eh_admin());
drop policy if exists "prevya perfis admin apaga" on public.prevya_perfis;
create policy "prevya perfis admin apaga" on public.prevya_perfis
  for delete to authenticated using (public.prevya_eh_admin());

drop policy if exists "prevya seguidores leitura publica" on public.prevya_seguidores;
create policy "prevya seguidores leitura publica" on public.prevya_seguidores
  for select to anon, authenticated using (true);
drop policy if exists "prevya seguidores segue" on public.prevya_seguidores;
create policy "prevya seguidores segue" on public.prevya_seguidores
  for insert to authenticated with check (seguidor_id = auth.uid());
drop policy if exists "prevya seguidores deixa de seguir" on public.prevya_seguidores;
create policy "prevya seguidores deixa de seguir" on public.prevya_seguidores
  for delete to authenticated using (seguidor_id = auth.uid() or public.prevya_eh_admin());

drop policy if exists "prevya posts leitura publica" on public.prevya_posts;
create policy "prevya posts leitura publica" on public.prevya_posts
  for select to anon, authenticated
  using ((status = 'ativo' and expira_em > now())
         or autor_id = auth.uid() or public.prevya_eh_admin());
drop policy if exists "prevya posts autor cria" on public.prevya_posts;
create policy "prevya posts autor cria" on public.prevya_posts
  for insert to authenticated with check (autor_id = auth.uid() and status = 'ativo');
drop policy if exists "prevya posts autor edita" on public.prevya_posts;
create policy "prevya posts autor edita" on public.prevya_posts
  for update to authenticated
  using (autor_id = auth.uid() or public.prevya_eh_admin())
  with check (autor_id = auth.uid() or public.prevya_eh_admin());
drop policy if exists "prevya posts autor apaga" on public.prevya_posts;
create policy "prevya posts autor apaga" on public.prevya_posts
  for delete to authenticated using (autor_id = auth.uid() or public.prevya_eh_admin());

drop policy if exists "prevya votos proprio" on public.prevya_votos;
create policy "prevya votos proprio" on public.prevya_votos
  for select to authenticated using (user_id = auth.uid() or public.prevya_eh_admin());
drop policy if exists "prevya votos vota" on public.prevya_votos;
create policy "prevya votos vota" on public.prevya_votos
  for insert to authenticated
  with check (user_id = auth.uid() and exists (
    select 1 from public.prevya_posts p
    where p.id = post_id and p.status = 'ativo' and p.expira_em > now()));
drop policy if exists "prevya votos troca" on public.prevya_votos;
create policy "prevya votos troca" on public.prevya_votos
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "prevya votos retira" on public.prevya_votos;
create policy "prevya votos retira" on public.prevya_votos
  for delete to authenticated using (user_id = auth.uid() or public.prevya_eh_admin());

drop policy if exists "prevya curtidas propria" on public.prevya_curtidas;
create policy "prevya curtidas propria" on public.prevya_curtidas
  for select to authenticated using (user_id = auth.uid() or public.prevya_eh_admin());
drop policy if exists "prevya curtidas curte" on public.prevya_curtidas;
create policy "prevya curtidas curte" on public.prevya_curtidas
  for insert to authenticated
  with check (user_id = auth.uid() and exists (
    select 1 from public.prevya_posts p
    where p.id = post_id and p.status = 'ativo' and p.expira_em > now()));
drop policy if exists "prevya curtidas descurte" on public.prevya_curtidas;
create policy "prevya curtidas descurte" on public.prevya_curtidas
  for delete to authenticated using (user_id = auth.uid() or public.prevya_eh_admin());

drop policy if exists "prevya comentarios leitura publica" on public.prevya_comentarios;
create policy "prevya comentarios leitura publica" on public.prevya_comentarios
  for select to anon, authenticated
  using (status = 'visivel' or autor_id = auth.uid() or public.prevya_eh_admin());
drop policy if exists "prevya comentarios comenta" on public.prevya_comentarios;
create policy "prevya comentarios comenta" on public.prevya_comentarios
  for insert to authenticated
  with check (autor_id = auth.uid() and status = 'visivel' and exists (
    select 1 from public.prevya_posts p
    where p.id = post_id and p.status = 'ativo' and p.expira_em > now()));
drop policy if exists "prevya comentarios apaga" on public.prevya_comentarios;
create policy "prevya comentarios apaga" on public.prevya_comentarios
  for delete to authenticated using (autor_id = auth.uid() or public.prevya_eh_admin());
drop policy if exists "prevya comentarios admin modera" on public.prevya_comentarios;
create policy "prevya comentarios admin modera" on public.prevya_comentarios
  for update to authenticated
  using (public.prevya_eh_admin()) with check (public.prevya_eh_admin());

drop policy if exists "prevya denuncias denuncia" on public.prevya_denuncias;
create policy "prevya denuncias denuncia" on public.prevya_denuncias
  for insert to authenticated with check (denunciante_id = auth.uid());
drop policy if exists "prevya denuncias admin le" on public.prevya_denuncias;
create policy "prevya denuncias admin le" on public.prevya_denuncias
  for select to authenticated using (public.prevya_eh_admin());
drop policy if exists "prevya denuncias admin resolve" on public.prevya_denuncias;
create policy "prevya denuncias admin resolve" on public.prevya_denuncias
  for update to authenticated
  using (public.prevya_eh_admin()) with check (public.prevya_eh_admin());


drop policy if exists "prevya notificacoes dono le" on public.prevya_notificacoes;
create policy "prevya notificacoes dono le" on public.prevya_notificacoes
  for select to authenticated using (user_id = auth.uid() or public.prevya_eh_admin());
drop policy if exists "prevya notificacoes dono marca lida" on public.prevya_notificacoes;
create policy "prevya notificacoes dono marca lida" on public.prevya_notificacoes
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "prevya notificacoes dono apaga" on public.prevya_notificacoes;
create policy "prevya notificacoes dono apaga" on public.prevya_notificacoes
  for delete to authenticated using (user_id = auth.uid() or public.prevya_eh_admin());
-- Sem policy de insert: notificação só nasce dos triggers security definer.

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


-- ---------------------------------------------------------------- grants
-- Sem grant o PostgREST devolve 401 mesmo com policy certa (lição do Izanagi).
grant select on public.prevya_perfis, public.prevya_seguidores,
  public.prevya_posts, public.prevya_comentarios to anon, authenticated;
grant update, delete on public.prevya_perfis to authenticated;
grant insert, delete on public.prevya_seguidores to authenticated;
grant insert, update, delete on public.prevya_posts to authenticated;
grant select, insert, update, delete on public.prevya_votos to authenticated;
grant select, insert, delete on public.prevya_curtidas to authenticated;
grant insert, update, delete on public.prevya_comentarios to authenticated;
grant select, insert, update on public.prevya_denuncias to authenticated;
grant select, update, delete on public.prevya_notificacoes to authenticated;
grant select, insert, delete on public.prevya_salvos to authenticated;

-- --------------------------------------------------------------- storage
-- Leitura pública; escrita só na própria pasta ({user_id}/arquivo).
insert into storage.buckets (id, name, public)
values ('prevya-avatars','prevya-avatars',true),
       ('prevya-audio','prevya-audio',true),
       ('prevya-capas','prevya-capas',true)
on conflict (id) do update set public = true;

drop policy if exists "prevya storage leitura publica" on storage.objects;
create policy "prevya storage leitura publica" on storage.objects
  for select to anon, authenticated
  using (bucket_id in ('prevya-avatars','prevya-audio','prevya-capas'));
drop policy if exists "prevya storage dono sobe" on storage.objects;
create policy "prevya storage dono sobe" on storage.objects
  for insert to authenticated
  with check (bucket_id in ('prevya-avatars','prevya-audio','prevya-capas')
              and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "prevya storage dono atualiza" on storage.objects;
create policy "prevya storage dono atualiza" on storage.objects
  for update to authenticated
  using (bucket_id in ('prevya-avatars','prevya-audio','prevya-capas')
         and ((storage.foldername(name))[1] = auth.uid()::text or public.prevya_eh_admin()))
  with check (bucket_id in ('prevya-avatars','prevya-audio','prevya-capas')
         and ((storage.foldername(name))[1] = auth.uid()::text or public.prevya_eh_admin()));
drop policy if exists "prevya storage dono apaga" on storage.objects;
create policy "prevya storage dono apaga" on storage.objects
  for delete to authenticated
  using (bucket_id in ('prevya-avatars','prevya-audio','prevya-capas')
         and ((storage.foldername(name))[1] = auth.uid()::text or public.prevya_eh_admin()));

-- Admin do Cristian (etapa 4): depois que ele criar a conta de artista, rodar:
-- update public.prevya_perfis set eh_admin = true where usuario = '<usuario dele>';
