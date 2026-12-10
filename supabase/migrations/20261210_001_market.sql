-- SupaStocks: a play-money stock market for hackathon projects.
-- Prices follow a linear bonding curve: price(supply) = 1000 + 50 * supply (KRW, play money).

create table public.players (
  id uuid primary key default gen_random_uuid(),
  nickname text not null check (char_length(nickname) between 2 and 20),
  cash bigint not null default 1000000 check (cash >= 0),
  created_at timestamptz not null default now()
);

-- Secrets live in their own table that the API can never read.
create table public.player_secrets (
  player_id uuid primary key references public.players on delete cascade,
  secret uuid not null unique default gen_random_uuid()
);

create table public.stocks (
  id uuid primary key default gen_random_uuid(),
  ticker text not null unique check (ticker ~ '^[A-Z]{2,5}$'),
  name text not null check (char_length(name) between 2 and 40),
  pitch text not null default '' check (char_length(pitch) <= 120),
  owner_id uuid references public.players on delete set null,
  supply int not null default 0 check (supply >= 0),
  price bigint not null default 1000,
  volume bigint not null default 0,
  created_at timestamptz not null default now()
);
create unique index stocks_one_per_owner on public.stocks (owner_id) where owner_id is not null;

create table public.holdings (
  player_id uuid not null references public.players on delete cascade,
  stock_id uuid not null references public.stocks on delete cascade,
  qty int not null check (qty >= 0),
  primary key (player_id, stock_id)
);

create table public.trades (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.players on delete cascade,
  stock_id uuid not null references public.stocks on delete cascade,
  side text not null check (side in ('buy', 'sell')),
  qty int not null check (qty > 0),
  total bigint not null,
  price_after bigint not null,
  created_at timestamptz not null default now()
);
create index trades_created_idx on public.trades (created_at desc);
create index trades_stock_idx on public.trades (stock_id);
create index trades_player_idx on public.trades (player_id);

create table public.price_ticks (
  id bigint generated always as identity primary key,
  stock_id uuid not null references public.stocks on delete cascade,
  price bigint not null,
  at timestamptz not null default now()
);
create index price_ticks_stock_at_idx on public.price_ticks (stock_id, at);
create index holdings_stock_idx on public.holdings (stock_id);

-- Pricing helpers ----------------------------------------------------------
create function public.curve_price(p_supply int) returns bigint
language sql immutable set search_path = '' as $$ select 1000 + 50 * p_supply::bigint $$;

-- Cost of buying p_qty shares starting at supply p_supply (sum of the curve).
create function public.curve_cost(p_supply int, p_qty int) returns bigint
language sql immutable set search_path = '' as $$
  select p_qty::bigint * 1000 + 50 * (p_qty::bigint * p_supply + p_qty::bigint * (p_qty - 1) / 2)
$$;

-- Resolve a secret to a player id or fail.
create function public._player(p_secret uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  select player_id into v from public.player_secrets where secret = p_secret;
  if v is null then raise exception 'Unknown player. Please rejoin.'; end if;
  return v;
end $$;

-- Public RPCs ---------------------------------------------------------------
create function public.join_market(p_nickname text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_secret uuid;
begin
  insert into public.players (nickname) values (btrim(p_nickname)) returning id into v_id;
  insert into public.player_secrets (player_id) values (v_id) returning secret into v_secret;
  return json_build_object('player_id', v_id, 'secret', v_secret);
end $$;

create function public.list_stock(p_secret uuid, p_ticker text, p_name text, p_pitch text)
returns public.stocks
language plpgsql security definer set search_path = '' as $$
declare v_player uuid := public._player(p_secret); v_row public.stocks;
begin
  if exists (select 1 from public.stocks where owner_id = v_player) then
    raise exception 'You already listed a project.';
  end if;
  if exists (select 1 from public.stocks where ticker = upper(btrim(p_ticker))) then
    raise exception 'Ticker $% is taken.', upper(btrim(p_ticker));
  end if;
  insert into public.stocks (ticker, name, pitch, owner_id)
  values (upper(btrim(p_ticker)), btrim(p_name), coalesce(btrim(p_pitch), ''), v_player)
  returning * into v_row;
  insert into public.price_ticks (stock_id, price) values (v_row.id, v_row.price);
  return v_row;
end $$;

create function public.buy(p_secret uuid, p_stock uuid, p_qty int) returns json
language plpgsql security definer set search_path = '' as $$
declare
  v_player uuid := public._player(p_secret);
  v_stock public.stocks;
  v_cost bigint;
  v_cash bigint;
begin
  if p_qty is null or p_qty < 1 or p_qty > 50 then raise exception 'You can buy 1 to 50 shares per trade.'; end if;
  select * into v_stock from public.stocks where id = p_stock for update;
  if not found then raise exception 'Stock not found.'; end if;
  if v_stock.owner_id = v_player then raise exception 'No insider trading! You cannot buy your own stock.'; end if;
  v_cost := public.curve_cost(v_stock.supply, p_qty);
  select cash into v_cash from public.players where id = v_player for update;
  if v_cash < v_cost then raise exception 'Not enough cash: need ₩%, you have ₩%.', v_cost, v_cash; end if;

  update public.players set cash = cash - v_cost where id = v_player;
  update public.stocks set supply = supply + p_qty, price = public.curve_price(supply + p_qty), volume = volume + v_cost
    where id = p_stock returning * into v_stock;
  insert into public.holdings (player_id, stock_id, qty) values (v_player, p_stock, p_qty)
    on conflict (player_id, stock_id) do update set qty = public.holdings.qty + excluded.qty;
  insert into public.trades (player_id, stock_id, side, qty, total, price_after)
    values (v_player, p_stock, 'buy', p_qty, v_cost, v_stock.price);
  insert into public.price_ticks (stock_id, price) values (p_stock, v_stock.price);
  return json_build_object('cost', v_cost, 'price', v_stock.price, 'cash', v_cash - v_cost);
end $$;

create function public.sell(p_secret uuid, p_stock uuid, p_qty int) returns json
language plpgsql security definer set search_path = '' as $$
declare
  v_player uuid := public._player(p_secret);
  v_stock public.stocks;
  v_have int;
  v_proceeds bigint;
  v_cash bigint;
begin
  if p_qty is null or p_qty < 1 then raise exception 'Sell at least 1 share.'; end if;
  select * into v_stock from public.stocks where id = p_stock for update;
  if not found then raise exception 'Stock not found.'; end if;
  select qty into v_have from public.holdings where player_id = v_player and stock_id = p_stock for update;
  if coalesce(v_have, 0) < p_qty then raise exception 'You only own % shares.', coalesce(v_have, 0); end if;
  v_proceeds := public.curve_cost(v_stock.supply - p_qty, p_qty);

  update public.players set cash = cash + v_proceeds where id = v_player returning cash into v_cash;
  update public.stocks set supply = supply - p_qty, price = public.curve_price(supply - p_qty), volume = volume + v_proceeds
    where id = p_stock returning * into v_stock;
  update public.holdings set qty = qty - p_qty where player_id = v_player and stock_id = p_stock;
  delete from public.holdings where player_id = v_player and stock_id = p_stock and qty = 0;
  insert into public.trades (player_id, stock_id, side, qty, total, price_after)
    values (v_player, p_stock, 'sell', p_qty, v_proceeds, v_stock.price);
  insert into public.price_ticks (stock_id, price) values (p_stock, v_stock.price);
  return json_build_object('proceeds', v_proceeds, 'price', v_stock.price, 'cash', v_cash);
end $$;

-- Leaderboard: net worth = cash + current value of shares.
create view public.leaderboard with (security_invoker = true) as
select p.id, p.nickname, p.cash,
       p.cash + coalesce(sum(h.qty * s.price), 0)::bigint as net_worth
from public.players p
left join public.holdings h on h.player_id = p.id
left join public.stocks s on s.id = h.stock_id
group by p.id;

-- Security ------------------------------------------------------------------
alter table public.players enable row level security;
alter table public.player_secrets enable row level security;
alter table public.stocks enable row level security;
alter table public.holdings enable row level security;
alter table public.trades enable row level security;
alter table public.price_ticks enable row level security;

create policy "public read" on public.players for select to anon, authenticated using (true);
create policy "public read" on public.stocks for select to anon, authenticated using (true);
create policy "public read" on public.holdings for select to anon, authenticated using (true);
create policy "public read" on public.trades for select to anon, authenticated using (true);
create policy "public read" on public.price_ticks for select to anon, authenticated using (true);
-- player_secrets: RLS on, no policies, no grants -> unreadable through the API.

grant select on public.players, public.stocks, public.holdings, public.trades, public.price_ticks, public.leaderboard
  to anon, authenticated;
revoke all on public.player_secrets from anon, authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.join_market(text), public.list_stock(uuid, text, text, text),
  public.buy(uuid, uuid, int), public.sell(uuid, uuid, int),
  public.curve_price(int), public.curve_cost(int, int)
  to anon, authenticated;

-- Realtime --------------------------------------------------------------------
alter publication supabase_realtime add table public.stocks, public.trades;

-- The house stock.
insert into public.stocks (ticker, name, pitch) values
  ('SUPA', 'SupaStocks', 'The market you are trading on right now. Very meta. Very bullish.');
insert into public.price_ticks (stock_id, price) select id, price from public.stocks;
