-- MyCasts: aplicar uma só vez, sem dados de exemplo. O titular é cadastrado fora desta migração.
begin;
create schema mycasts_private;
revoke all on schema mycasts_private from public, anon, authenticated;
grant usage on schema mycasts_private to authenticated;

create table mycasts_private.owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid unique not null references auth.users(id) on delete cascade
);
alter table mycasts_private.owner enable row level security;
revoke all on table mycasts_private.owner from public, anon, authenticated;
-- Only the database administrator may authorize a user. No email or writable JWT metadata.
create function mycasts_private.allowed() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from mycasts_private.owner where user_id = (select auth.uid()))
$$;
revoke execute on function mycasts_private.allowed() from public, anon, authenticated;
grant execute on function mycasts_private.allowed() to authenticated;

create sequence mycasts_private.revision;
grant usage on sequence mycasts_private.revision to authenticated;
-- Serialize writers: a reader never advances the cursor past an uncommitted earlier change.
create function mycasts_private.stamp() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(428042, 15);
  if tg_op = 'UPDATE' and (old.id <> new.id or old.owner_id <> new.owner_id) then
    raise exception 'immutable owner and id' using errcode='42501';
  end if;
  new.revision := nextval('mycasts_private.revision');
  new.updated_at := clock_timestamp();
  new.client_ms := least(new.client_ms, floor(extract(epoch from new.updated_at)*1000)::bigint + 300000);
  return new;
end
$$;
revoke execute on function mycasts_private.stamp() from public, anon, authenticated;
-- Each record has its own revision. A NULL payload is a synchronized deletion, carrying no private body.
do $migration$
declare tbl text;
begin
  foreach tbl in array array['podcasts', 'rss_feeds', 'episodes', 'playback_progress', 'listening_sessions', 'playlists', 'bookmarks', 'playback_queue', 'user_settings'] loop
    execute format($ddl$
      create table public.%I (
        owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
        id uuid not null default gen_random_uuid(),
        payload jsonb,
        client_ms bigint not null check(client_ms > 0),
        revision bigint not null,
        updated_at timestamptz not null default now(),
        primary key (owner_id,id),
        check(payload is null or (jsonb_typeof(payload)='object' and payload ? 'id' and (payload->>'id')::uuid=id and octet_length(payload::text) <= 3000000))
      )$ddl$,tbl);
    execute format('alter table public.%I enable row level security',tbl);
    execute format('revoke all on table public.%I from public, anon, authenticated',tbl);
    execute format('grant select,insert,update on table public.%I to authenticated',tbl);
    execute format('create policy read_own on public.%I for select to authenticated using ((select mycasts_private.allowed()) and (select auth.uid())=owner_id)',tbl);
    execute format('create policy insert_own on public.%I for insert to authenticated with check ((select mycasts_private.allowed()) and (select auth.uid())=owner_id)',tbl);
    execute format('create policy edit_own on public.%I for update to authenticated using ((select mycasts_private.allowed()) and (select auth.uid())=owner_id) with check ((select mycasts_private.allowed()) and (select auth.uid())=owner_id)',tbl);
    execute format('create trigger stamp before insert or update on public.%I for each row execute function mycasts_private.stamp()',tbl);
    execute format('create index on public.%I(owner_id,revision)',tbl);
  end loop;
end
$migration$;

alter table public.podcasts add column name text generated always as (payload->>'name') stored,
  add check (payload is null or coalesce(length(payload->>'name'),0)>0);
alter table public.rss_feeds add column podcast_id uuid generated always as ((payload->>'podcastId')::uuid) stored,
  add foreign key(owner_id,podcast_id) references public.podcasts(owner_id,id),
  add check (payload is null or podcast_id is not null);
create index on public.rss_feeds(owner_id,podcast_id);
create unique index rss_url on public.rss_feeds(owner_id,md5(payload->>'url')) where payload is not null;
alter table public.episodes
  add column podcast_id uuid generated always as ((payload->>'podcastId')::uuid) stored,
  add column feed_id uuid generated always as ((payload->>'feedId')::uuid) stored,
  add column title text generated always as (payload->>'title') stored,
  add column published text generated always as (payload->>'published') stored,
  add column duration_ms bigint generated always as ((payload->>'duration')::bigint) stored,
  add column file_id text generated always as (payload#>>'{file,key}') stored,
  add column provider text generated always as (payload#>>'{file,provider}') stored,
  add foreign key(owner_id,podcast_id) references public.podcasts(owner_id,id),
  add foreign key(owner_id,feed_id) references public.rss_feeds(owner_id,id),
  add check (payload is null or (podcast_id is not null and title is not null and duration_ms>=0 and file_id is not null and provider is not null and provider in ('drive','rss')));
create index on public.episodes(owner_id,podcast_id,published);
create index on public.episodes(owner_id,feed_id);
create unique index episode_drive on public.episodes(owner_id,file_id) where provider='drive';
create unique index episode_rss on public.episodes(owner_id,feed_id,md5(payload->>'guid')) where feed_id is not null and payload ? 'guid';

alter table public.playback_progress add foreign key(owner_id,id) references public.episodes(owner_id,id),
  add column position_ms bigint generated always as ((payload->>'position')::bigint) stored,
  add column completed boolean generated always as ((payload->>'completed')::boolean) stored,
  add column session_id uuid generated always as ((payload->>'session')::uuid) stored,
  add check(payload is null or (position_ms is not null and position_ms>=0 and session_id is not null and completed is not null));
alter table public.listening_sessions
  add column episode_id uuid generated always as ((payload->>'episodeId')::uuid) stored,
  add column started_ms bigint generated always as ((payload->>'started')::bigint) stored,
  add column elapsed_ms bigint generated always as ((payload->>'elapsed')::bigint) stored,
  add foreign key(owner_id,episode_id) references public.episodes(owner_id,id),
  add check(payload is null or (episode_id is not null and elapsed_ms>=0));
create index on public.listening_sessions(owner_id,episode_id,started_ms);
alter table public.bookmarks add column episode_id uuid generated always as ((payload->>'episodeId')::uuid) stored,
  add foreign key(owner_id,episode_id) references public.episodes(owner_id,id),
  add check(payload is null or (episode_id is not null and (payload->>'position')::bigint>=0));
create index on public.bookmarks(owner_id,episode_id);
alter table public.playback_queue add column current_episode uuid generated always as ((payload->>'current')::uuid) stored,
  add foreign key(owner_id,current_episode) references public.episodes(owner_id,id),
  add check(id='00000000-0000-4000-8000-000000000001');
create index on public.playback_queue(owner_id,current_episode);
alter table public.user_settings add check(id='00000000-0000-4000-8000-000000000001');

-- Maintain relational membership and reject references to episodes in another library.
create table mycasts_private.members (
  owner_id uuid not null,
  playlist_id uuid,
  queue_id uuid,
  episode_id uuid not null,
  ordinal bigint not null,
  check(num_nonnulls(playlist_id,queue_id)=1),
  foreign key(owner_id,playlist_id) references public.playlists(owner_id,id) on delete cascade,
  foreign key(owner_id,queue_id) references public.playback_queue(owner_id,id) on delete cascade,
  foreign key(owner_id,episode_id) references public.episodes(owner_id,id) on delete cascade,
  unique nulls not distinct (owner_id,playlist_id,queue_id,ordinal)
);
create index on mycasts_private.members(owner_id,queue_id);
create index on mycasts_private.members(owner_id,episode_id);
alter table mycasts_private.members enable row level security;
revoke all on mycasts_private.members from public,anon,authenticated;
grant select,insert,delete on mycasts_private.members to authenticated;
create policy own_members on mycasts_private.members for all to authenticated
using ((select mycasts_private.allowed()) and owner_id=(select auth.uid()))
with check ((select mycasts_private.allowed()) and owner_id=(select auth.uid()));
create function mycasts_private.index_members() returns trigger language plpgsql set search_path='' as $$
declare is_list boolean := tg_table_name='playlists';
begin
  if tg_op='UPDATE' and (old.payload->'items') is not distinct from (new.payload->'items') then return new; end if;
  delete from mycasts_private.members where owner_id=new.owner_id
    and (case when is_list then playlist_id else queue_id end)=new.id;
  insert into mycasts_private.members(owner_id,playlist_id,queue_id,episode_id,ordinal)
  select new.owner_id, case when is_list then new.id end, case when not is_list then new.id end, v::uuid,n
    from jsonb_array_elements_text(new.payload->'items') with ordinality as l(v,n);
  return new;
end
$$;
revoke execute on function mycasts_private.index_members() from public,anon,authenticated;
create trigger maintain_items after insert or update on public.playlists for each row execute function mycasts_private.index_members();
create trigger maintain_items after insert or update on public.playback_queue for each row execute function mycasts_private.index_members();

create view public.mycasts_changes with (security_invoker=true) as
  select 'podcasts'::text as kind,id,payload as data,client_ms as changed,revision from public.podcasts
  union all
  select 'feeds'::text as kind,id,payload as data,client_ms as changed,revision from public.rss_feeds
  union all
  select 'episodes'::text as kind,id,payload as data,client_ms as changed,revision from public.episodes
  union all
  select 'progress'::text as kind,id,payload as data,client_ms as changed,revision from public.playback_progress
  union all
  select 'sessions'::text as kind,id,payload as data,client_ms as changed,revision from public.listening_sessions
  union all
  select 'playlists'::text as kind,id,payload as data,client_ms as changed,revision from public.playlists
  union all
  select 'bookmarks'::text as kind,id,payload as data,client_ms as changed,revision from public.bookmarks
  union all
  select 'queue'::text as kind,id,payload as data,client_ms as changed,revision from public.playback_queue
  union all
  select 'settings'::text as kind,id,payload as data,client_ms as changed,revision from public.user_settings;
revoke all on public.mycasts_changes from public,anon,authenticated;
grant select on public.mycasts_changes to authenticated;

create function public.mycasts_owner() returns boolean language sql stable security invoker set search_path='' as $$
  select mycasts_private.allowed()
$$;
revoke all on function public.mycasts_owner() from public,anon,authenticated;
grant execute on function public.mycasts_owner() to authenticated;

create function public.mycasts_sync(batch jsonb, cursor_rev bigint) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  op jsonb; kind_name text; target text; record_id uuid; body jsonb; old_body jsonb;
  stamp_ms bigint; old_ms bigint; last_rev bigint; allowed boolean;
  ack jsonb := '[]'::jsonb; page jsonb; uid uuid := auth.uid();
begin
  if uid is null or not mycasts_private.allowed() then raise exception 'forbidden' using errcode='42501'; end if;
  if jsonb_typeof(batch)<>'array' or jsonb_array_length(batch)>100 or cursor_rev<0 then raise exception 'invalid batch'; end if;
  if jsonb_array_length(batch)>0 then perform pg_advisory_xact_lock(428042, 15); end if;
  for op in select value from jsonb_array_elements(batch) loop
    kind_name := op->>'kind';
    target := case kind_name
      when 'podcasts' then 'podcasts'
      when 'feeds' then 'rss_feeds'
      when 'episodes' then 'episodes'
      when 'progress' then 'playback_progress'
      when 'sessions' then 'listening_sessions'
      when 'playlists' then 'playlists'
      when 'bookmarks' then 'bookmarks'
      when 'queue' then 'playback_queue'
      when 'settings' then 'user_settings'
      else null end;
    if target is null then raise exception 'invalid kind'; end if;
    record_id := (op->>'id')::uuid;
    body := nullif(op->'data','null'::jsonb);
    stamp_ms := (op->>'changed')::bigint;
    execute format('select payload,client_ms,revision from public.%I where owner_id=$1 and id=$2',target)
      into old_body,old_ms,last_rev using uid,record_id;
    allowed := last_rev is null or stamp_ms>old_ms;
    if kind_name='progress' and old_body is not null and body is not null then
      if body->>'session'=old_body->>'session' then
        allowed := (body->>'sequence')::bigint>(old_body->>'sequence')::bigint;
      elsif (op->>'revision')::bigint < last_rev and (body->>'started')::bigint < (old_body->>'started')::bigint
        and body->>'action' not in ('play','seek','manual','restart') then
        allowed := false;
      end if;
    end if;
    if allowed then
      execute format('insert into public.%I(owner_id,id,payload,client_ms) values ($1,$2,$3,$4)
        on conflict(owner_id,id) do update set payload=excluded.payload, client_ms=excluded.client_ms
        returning payload,client_ms,revision',target)
        into old_body,old_ms,last_rev using uid,record_id,body,stamp_ms;
    end if;
    ack := ack || jsonb_build_array(jsonb_build_object('kind',kind_name,'id',record_id,'data',old_body,'changed',old_ms,'revision',last_rev));
  end loop;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.revision),'[]'::jsonb) into page
    from (select * from public.mycasts_changes where revision>cursor_rev order by revision limit 150) r;
  return jsonb_build_object('rows',page,'accepted',ack,'more',jsonb_array_length(page)=150);
end
$$;
revoke all on function public.mycasts_sync(jsonb,bigint) from public,anon,authenticated;
grant execute on function public.mycasts_sync(jsonb,bigint) to authenticated;
commit;
