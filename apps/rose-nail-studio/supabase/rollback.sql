-- Rosé Nail Studio rollback: drops ONLY rn_ objects (tables, functions, types, policies, bucket rn-gallery).
-- Never touches non-rn_ objects. Extension btree_gist is shared and intentionally NOT dropped.
-- Not placed in migrations/ on purpose (the Supabase CLI would run it as a migration).

-- storage: policies, objects and bucket of rn-gallery
do $$ begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists rn_gallery_owner_select on storage.objects;
    drop policy if exists rn_gallery_owner_insert on storage.objects;
    drop policy if exists rn_gallery_owner_update on storage.objects;
    drop policy if exists rn_gallery_owner_delete on storage.objects;
    delete from storage.objects where bucket_id = 'rn-gallery';
    delete from storage.buckets where id = 'rn-gallery';
  end if;
end $$;

-- tables (policies, triggers, indexes, constraints and owned sequences go with them)
do $$ declare r record; begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r','p') and c.relname like 'rn\_%' loop
    execute format('drop table if exists public.%I cascade', r.relname);
  end loop;
end $$;

-- functions (all overloads)
do $$ declare r record; begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'rn\_%' loop
    execute format('drop function if exists %s cascade', r.sig);
  end loop;
end $$;

-- enum types
do $$ declare r record; begin
  for r in select t.typname from pg_type t join pg_namespace n on n.oid = t.typnamespace
           where n.nspname = 'public' and t.typtype = 'e' and t.typname like 'rn\_%' loop
    execute format('drop type if exists public.%I cascade', r.typname);
  end loop;
end $$;
