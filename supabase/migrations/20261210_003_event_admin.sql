-- Event state: opening/closing bell + the real Builder Day top 3 (entered by the host at minute 60).
create table public.event_state (
  id int primary key default 1 check (id = 1),
  phase text not null default 'open' check (phase in ('open', 'closed')),
  real_top text[] not null default '{}',
  updated_at timestamptz not null default now()
);
insert into public.event_state default values;

-- Admin PIN hash. RLS on, no policies, no grants: unreadable through the API.
-- The PIN itself is set out-of-band and never committed.
create table public.admin_config (
  id int primary key default 1 check (id = 1),
  pin_hash text not null
);

alter table public.event_state enable row level security;
alter table public.admin_config enable row level security;
create policy "public read" on public.event_state for select to anon, authenticated using (true);
grant select on public.event_state to anon, authenticated;
revoke all on public.admin_config from anon, authenticated;
alter publication supabase_realtime add table public.event_state;

create function public.admin_update(p_pin text, p_phase text, p_real_top text[]) returns public.event_state
language plpgsql security definer set search_path = '' as $$
declare v_hash text; v_row public.event_state;
begin
  select pin_hash into v_hash from public.admin_config where id = 1;
  if v_hash is null or extensions.crypt(p_pin, v_hash) <> v_hash then raise exception 'Wrong admin PIN.'; end if;
  update public.event_state set
    phase = coalesce(p_phase, phase),
    real_top = coalesce((select array_agg(upper(btrim(t))) from unnest(p_real_top) t where btrim(t) <> ''), real_top),
    updated_at = now()
  where id = 1 returning * into v_row;
  return v_row;
end $$;
revoke execute on function public.admin_update(text, text, text[]) from public;
grant execute on function public.admin_update(text, text, text[]) to anon, authenticated;

-- Closing bell: once closed, every trade and new listing is rejected (the whole transaction rolls back).
create function public._market_open() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select phase from public.event_state where id = 1) = 'closed' then
    raise exception 'The market is closed 🔔';
  end if;
  return new;
end $$;
create trigger trades_market_open before insert on public.trades for each row execute function public._market_open();
create trigger stocks_market_open before insert on public.stocks for each row execute function public._market_open();
