begin;
alter table mycasts_private.members add column id uuid primary key default gen_random_uuid();
create policy deny_direct_owner_access on mycasts_private.owner as restrictive
  for all to public using (false) with check (false);
commit;
