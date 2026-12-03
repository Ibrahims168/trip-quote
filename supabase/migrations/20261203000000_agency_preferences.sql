-- ════════════════════════════════════════════════════════════════════
-- Agency preferences used by the quotation builder.
-- Additive only: existing quotations keep their references.
-- ════════════════════════════════════════════════════════════════════

alter table public.agencies
  add column if not exists default_valid_days integer not null default 14 check (default_valid_days between 1 and 365),
  add column if not exists min_margin numeric(5,2) not null default 5 check (min_margin between 0 and 100),
  add column if not exists default_show_item_prices boolean not null default false,
  add column if not exists quote_prefix text not null default 'Q' check (quote_prefix ~ '^[A-Z0-9]{1,6}$');

-- Agency owners/admins may edit these columns (RLS policy agencies_update still applies).
grant update (default_valid_days, min_margin, default_show_item_prices, quote_prefix) on public.agencies to authenticated;

-- Quotation numbering now uses the agency's prefix, e.g. HJ-1043.
create or replace function public.before_quote_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan   public.plan_tier;
  v_seq    integer;
  v_prefix text;
  v_count  integer;
begin
  update agencies set quote_seq = quote_seq + 1
   where id = new.agency_id
   returning plan, quote_seq, quote_prefix into v_plan, v_seq, v_prefix;

  if v_plan = 'free' then
    select count(*) into v_count from quotes
     where agency_id = new.agency_id
       and created_at >= date_trunc('month', now());
    if v_count >= 3 then
      raise exception 'PLAN_LIMIT_REACHED: The Free plan includes 3 quotations per month.'
        using errcode = 'P0001';
    end if;
  end if;

  new.reference := coalesce(nullif(v_prefix, ''), 'Q') || '-' || v_seq::text;
  return new;
end $$;
