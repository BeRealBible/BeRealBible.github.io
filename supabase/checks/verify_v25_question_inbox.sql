-- Optional SQL Editor check AFTER applying the migration, as the DB owner.
-- Run the WHOLE block together. Synthetic input only; nothing is kept. It
-- checks one fresh UUID, never lists existing questions or returns their text.
-- Run with at least two free slots today (all calls are denied at capacity);
-- both the synthetic row and its single increment roll back.
begin;
set local statement_timeout = '10s';
select pg_catalog.set_config('v25_probe.receipt', pg_catalog.gen_random_uuid()::text, true);
do $$
begin
  if exists (select 1 from paper_v25_inbox.questions where receipt_id = current_setting('v25_probe.receipt')::uuid) then
    raise exception 'Probe UUID already used; rerun the whole script with a fresh UUID';
  end if;
  if has_schema_privilege('anon','paper_v25_inbox','USAGE')
    or has_schema_privilege('authenticated','paper_v25_inbox','USAGE')
    or has_table_privilege('anon','paper_v25_inbox.questions','SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
    or has_table_privilege('authenticated','paper_v25_inbox.questions','SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
    or has_table_privilege('anon','paper_v25_inbox.daily_capacity','SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
    or has_table_privilege('authenticated','paper_v25_inbox.daily_capacity','SELECT, INSERT, UPDATE, DELETE, TRUNCATE') then
    raise exception 'Unexpected reader access to private inbox';
  end if;
end;
$$;
set local role anon;
select public.paper_v25_submit_question(current_setting('v25_probe.receipt')::uuid, '  Synthetic verification question?  ');
set local role authenticated;
select public.paper_v25_submit_question(current_setting('v25_probe.receipt')::uuid, 'Synthetic retry must not replace the first text.');
reset role;
do $$
begin
  if not exists (select 1 from paper_v25_inbox.questions
    where receipt_id = current_setting('v25_probe.receipt')::uuid
      and submitted_on = (statement_timestamp() at time zone 'UTC')::date
      and question_text = '  Synthetic verification question?  ') then
    raise exception 'RPC receipt, UTC date, fidelity or idempotency check failed';
  end if;
end;
$$;
rollback;
select 'PASS: write, retry and access checks; synthetic submission rolled back' as verification;
