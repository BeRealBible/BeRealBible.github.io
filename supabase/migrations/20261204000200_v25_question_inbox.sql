begin;

-- New, intentionally empty inbox. No import, user relation, source metadata,
-- exact timestamp, realtime publication or reader-facing view.
create schema paper_v25_inbox;
revoke all on schema paper_v25_inbox from public, anon, authenticated;
create table paper_v25_inbox.questions (
  receipt_id uuid primary key check (pg_catalog.substr(receipt_id::text, 15, 1) = '4'
    and pg_catalog.substr(receipt_id::text, 20, 1) in ('8','9','a','b')),
  submitted_on date not null,
  question_text text not null check (pg_catalog.char_length(question_text) between 1 and 4000
    -- Same blank-only rejection as JS trim(); this does NOT trim the saved text.
    and pg_catalog.btrim(question_text, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '')
);
alter table paper_v25_inbox.questions enable row level security;
revoke all on table paper_v25_inbox.questions from public, anon, authenticated;

-- One counter/lock for the whole UTC day, not a per-person quota. No question
-- content needs to be scanned and no visitor, IP, clock time or account key.
create table paper_v25_inbox.daily_capacity (
  day_utc date primary key,
  accepted integer not null check (accepted between 0 and 5000)
);
alter table paper_v25_inbox.daily_capacity enable row level security;
revoke all on table paper_v25_inbox.daily_capacity from public, anon, authenticated;

-- The only public interaction is this fixed submission. One random receipt is
-- reused for transport retries; a collision cannot read or replace anything.
create function public.paper_v25_submit_question(submission_id uuid, question_text text)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  today_utc date := (pg_catalog.statement_timestamp() at time zone 'UTC')::date;
  used integer;
begin
  -- A valid UTF-8 question cannot exceed 4 bytes per Unicode code point.
  if pg_catalog.octet_length($2) > 16000 then
    raise exception using errcode = '22023', message = 'Invalid question submission';
  end if;
  insert into paper_v25_inbox.daily_capacity (day_utc, accepted) values (today_utc, 0)
    on conflict (day_utc) do nothing;
  select accepted into strict used from paper_v25_inbox.daily_capacity
    where day_utc = today_utc for update;
  if used >= 5000 then
    -- Same response for fresh and previously used UUIDs. No existence probe.
    raise sqlstate 'PT429' using message = 'Daily question inbox is full';
  end if;
  insert into paper_v25_inbox.questions (receipt_id, submitted_on, question_text)
  values ($1, today_utc, $2)
  on conflict (receipt_id) do nothing;
  if found then
    update paper_v25_inbox.daily_capacity set accepted = accepted + 1 where day_utc = today_utc;
  end if;
exception when check_violation or not_null_violation then
  -- Do not return the failing row, submitted text or a stored question.
  raise exception using errcode = '22023', message = 'Invalid question submission';
end;
$$;
revoke all on function public.paper_v25_submit_question(uuid,text) from public, anon, authenticated;
grant execute on function public.paper_v25_submit_question(uuid,text) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
