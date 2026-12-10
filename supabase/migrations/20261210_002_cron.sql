-- Snapshot every stock price every 30 seconds so charts keep moving even when nobody trades.
create extension if not exists pg_cron;

select cron.schedule(
  'supastocks-price-snapshot',
  '30 seconds',
  $$ insert into public.price_ticks (stock_id, price) select id, price from public.stocks $$
);
