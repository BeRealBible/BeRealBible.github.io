begin;
set local lock_timeout='1500ms';
alter table public.paper_v25_notes
  add column created_at timestamptz,
  add column updated_at timestamptz;

-- Old writers use server time. V4 also carries offline edit times, never a history.
create function public.paper_v25_stamp_note() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
  stamp timestamptz := date_trunc('milliseconds',clock_timestamp());
  first_seen timestamptz;
  clocks jsonb := nullif(current_setting('paper.note_clocks',true),'')::jsonb;
begin
  if tg_op='UPDATE' and (new.body,new.refs,new.anchor_objects) is not distinct from (old.body,old.refs,old.anchor_objects) then
    return new;
  end if;
  if clocks->>'mutation'=new.last_mutation::text then
    if (clocks->>'edited')::bigint between 1 and (extract(epoch from stamp)*1000)::bigint then
      stamp:=timestamptz 'epoch'+(clocks->>'edited')::bigint*interval '1 millisecond';
    end if;
    if (clocks->>'created')::bigint between 1 and (extract(epoch from stamp)*1000)::bigint then
      first_seen:=timestamptz 'epoch'+(clocks->>'created')::bigint*interval '1 millisecond';
    end if;
  end if;
  if tg_op='INSERT' then
    new.created_at:=coalesce(first_seen,stamp);
    new.updated_at:=stamp;
  else
    new.created_at:=coalesce(old.created_at,case when first_seen<=coalesce(old.updated_at,stamp) then first_seen end);
    new.updated_at:=greatest(old.updated_at,new.created_at,stamp);
  end if;
  return new;
end $$;
revoke all on function public.paper_v25_stamp_note() from public,anon,authenticated;
create trigger paper_v25_stamp_note before insert or update of body,refs,anchor_objects
  on public.paper_v25_notes for each row execute function public.paper_v25_stamp_note();

create function public.paper_v25_note_write_v4(
  anchor_key text,anchors jsonb,note_body text,expected_revision integer,mutation_id uuid,anchor_objects jsonb,
  created_ms bigint,edited_ms bigint
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  result jsonb;
  stamps jsonb;
begin
  perform set_config('paper.note_clocks',jsonb_build_object('mutation',mutation_id,'created',created_ms,'edited',edited_ms)::text,true);
  result:=public.paper_v25_note_write_v3(anchor_key,anchors,note_body,expected_revision,mutation_id,anchor_objects);
  perform set_config('paper.note_clocks','',true);
  if result->>'ok'='true' then
    select jsonb_build_object('created',floor(extract(epoch from n.created_at)*1000)::bigint,
                             'updated',floor(extract(epoch from n.updated_at)*1000)::bigint)
      into stamps from public.paper_v25_notes n
      where n.user_id=(select auth.uid()) and n.note_key=anchor_key and n.last_mutation=mutation_id;
    return result||jsonb_build_object('times',stamps);
  end if;
  return result;
end $$;
revoke all on function public.paper_v25_note_write_v4(text,jsonb,text,integer,uuid,jsonb,bigint,bigint) from public,anon,authenticated;
grant execute on function public.paper_v25_note_write_v4(text,jsonb,text,integer,uuid,jsonb,bigint,bigint) to authenticated;

create or replace function public.paper_v25_note_list_v2() returns jsonb
language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('note_key',n.note_key,'refs',n.refs,'anchor_objects',n.anchor_objects,
    'body',n.body,'revision',n.revision,'times',jsonb_build_object(
      'created',floor(extract(epoch from n.created_at)*1000)::bigint,
      'updated',floor(extract(epoch from n.updated_at)*1000)::bigint)) order by n.note_key),'[]'::jsonb)
  from public.paper_v25_notes n where n.user_id=(select auth.uid());
$$;

-- Android already has revision-matched bodies. Return only the two times, never those bodies.
-- Optional first-upgrade seeds are existing local clocks, not the time of a read or login.
create function public.paper_v25_note_times_v1(seeds jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare
  who uuid:=auth.uid();
  now_ms bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
begin
  if who is null or jsonb_typeof(seeds) is distinct from 'array' or jsonb_array_length(seeds)>500
     or octet_length(seeds::text)>3000000 then raise exception 'Invalid note time request'; end if;
  if jsonb_array_length(seeds)>0 then
    with src as (
      select k,r,timestamptz 'epoch'+c*interval '1 millisecond' as ct,
        timestamptz 'epoch'+u*interval '1 millisecond' as ut
      from jsonb_to_recordset(seeds) as s(k text,r integer,c bigint,u bigint)
      where (c is null or c between 1 and now_ms) and (u is null or u between 1 and now_ms)
        and (c is null or u is null or c<=u)
    )
    update public.paper_v25_notes n set created_at=coalesce(n.created_at,s.ct),updated_at=coalesce(n.updated_at,s.ut)
      from src s where n.user_id=who and n.note_key=s.k and n.revision=s.r and n.body<>''
        and ((n.created_at is null and s.ct is not null) or (n.updated_at is null and s.ut is not null))
        and (n.created_at is null or s.ut is null or n.created_at<=s.ut)
        and (n.updated_at is null or s.ct is null or s.ct<=n.updated_at);
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('note_key',n.note_key,'revision',n.revision,
    'times',jsonb_build_object('created',floor(extract(epoch from n.created_at)*1000)::bigint,
                               'updated',floor(extract(epoch from n.updated_at)*1000)::bigint))),'[]'::jsonb)
    from public.paper_v25_notes n where n.user_id=who and n.body<>'');
end $$;
revoke all on function public.paper_v25_note_times_v1(jsonb) from public,anon,authenticated;
grant execute on function public.paper_v25_note_times_v1(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
