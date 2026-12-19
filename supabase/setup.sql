-- Run once in the Supabase SQL Editor. Safe to rerun.
begin;
create schema if not exists receipt_private;
revoke all on schema receipt_private from public, anon, authenticated;
create table if not exists receipt_private.receipts (
  token text primary key,
  channel uuid not null default gen_random_uuid(),
  revision integer not null default 1,
  created_ms bigint not null,
  products jsonb not null
);
alter table receipt_private.receipts enable row level security;
revoke all on receipt_private.receipts from public, anon, authenticated;

create or replace function public.receipt_sync(payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  op text := payload->>'action';
  link text := payload->>'id';
  products_in jsonb := payload->'items';
  product jsonb;
  participants jsonb;
  r receipt_private.receipts%rowtype;
  conflict boolean := false;
  ms bigint := floor(extract(epoch from now()) * 1000);
begin
  if op is null or op not in ('read','save','create') then raise exception 'invalid action'; end if;
  if op <> 'create' and (link is null or link !~ '^[0-9a-f]{48}$') then raise exception 'invalid link'; end if;
  if op <> 'read' then
    if jsonb_typeof(products_in) is distinct from 'array' or jsonb_array_length(products_in)>2000 or octet_length(products_in::text)>500000 then raise exception 'invalid items'; end if;
    for product in select value from jsonb_array_elements(products_in) loop
      participants := product->'shared';
      if jsonb_typeof(product) is distinct from 'object'
        or product - array['name','price','payer','shared'] <> '{}'::jsonb
        or jsonb_typeof(product->'name') is distinct from 'string' or length(product->>'name')>80
        or jsonb_typeof(product->'price') is distinct from 'number' or product->>'price' !~ '^[1-9][0-9]{0,9}$'
        or not (product ? 'payer') or product->'payer' not in ('0'::jsonb,'1'::jsonb,'2'::jsonb)
        or jsonb_typeof(participants) is distinct from 'array' or jsonb_array_length(participants) not between 1 and 3
        or (select count(distinct x) from jsonb_array_elements(participants) t(x) where x in ('0'::jsonb,'1'::jsonb,'2'::jsonb)) <> jsonb_array_length(participants)
      then raise exception 'invalid item'; end if;
    end loop;
  end if;
  if op='create' then
    link := substr(replace(gen_random_uuid()::text || gen_random_uuid()::text,'-',''),1,48);
    if payload->>'date' ~ '^[1-9][0-9]{0,12}$' then ms := least(ms,(payload->>'date')::bigint); end if;
    insert into receipt_private.receipts(token,created_ms,products) values (link,ms,products_in) returning * into r;
  elsif op='save' then
    update receipt_private.receipts set products=products_in,revision=revision+1
      where token=link and revision=(payload->>'version')::integer returning * into r;
    conflict := not found;
    if not conflict then
      begin
        perform realtime.send('{}'::jsonb, 'changed', 'receipt:' || r.channel::text, false);
      exception when others then
        -- Realtime is optional. The client also refreshes via RPC.
        null;
      end;
    end if;
  end if;
  if op='read' or conflict then
    select * into r from receipt_private.receipts where token=link;
    if not found then return jsonb_build_object('missing',true); end if;
  end if;
  return jsonb_build_object('id',r.token,'channel',r.channel,'items',r.products,'date',r.created_ms,'version',r.revision,'conflict',conflict);
end;
$$;
revoke all on function public.receipt_sync(jsonb) from public, anon, authenticated;
grant execute on function public.receipt_sync(jsonb) to anon;
notify pgrst, 'reload schema';
commit;
