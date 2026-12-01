-- 0012: bloqueio de horários pelo profissional
--
-- O profissional marca um intervalo em que não atende (folga, almoço, compromisso).
-- Regras garantidas no banco:
--   1. só o dono do negócio cria, vê e apaga bloqueios do próprio negócio;
--   2. o fim do bloqueio é depois do início;
--   3. não dá para bloquear um intervalo que já tem reserva confirmada;
--   4. não dá para reservar um horário que encosta em um bloqueio;
--   5. os horários bloqueados aparecem como ocupados para o cliente (get_busy_slots).

create table public.time_blocks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  date date not null,
  start_time time not null,
  end_time time not null,
  reason text,
  created_at timestamptz not null default now(),
  constraint time_blocks_fim_depois_do_inicio check (end_time > start_time)
);
create index time_blocks_business_date_idx on public.time_blocks (business_id, date);

grant select, insert, delete on public.time_blocks to authenticated;
grant all on public.time_blocks to service_role;
alter table public.time_blocks enable row level security;

create policy "owner reads blocks" on public.time_blocks for select to authenticated
  using (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));
create policy "owner creates blocks" on public.time_blocks for insert to authenticated
  with check (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));
create policy "owner deletes blocks" on public.time_blocks for delete to authenticated
  using (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));

-- 3. bloqueio não pode cobrir reserva confirmada
create or replace function public.time_blocks_check()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if exists (
    select 1 from public.bookings x
    where x.business_id = new.business_id and x.date = new.date and x.status = 'confirmed'
      and x.time < new.end_time
      and new.start_time < x.time + make_interval(mins => x.duration)
  ) then
    raise exception 'Já existe uma reserva confirmada nesse intervalo. Cancele a reserva antes de bloquear.';
  end if;
  return new;
end $$;
create trigger time_blocks_check_trg before insert on public.time_blocks
  for each row execute function public.time_blocks_check();

-- 4. reserva não pode encostar em bloqueio
create or replace function public.bookings_block_check()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'confirmed' and exists (
    select 1 from public.time_blocks t
    where t.business_id = new.business_id and t.date = new.date
      and t.start_time < new.time + make_interval(mins => new.duration)
      and new.time < t.end_time
  ) then
    raise exception 'Este horário não está disponível (bloqueado pelo profissional).';
  end if;
  return new;
end $$;
create trigger bookings_block_check_trg before insert or update on public.bookings
  for each row execute function public.bookings_block_check();

-- 5. horários bloqueados contam como ocupados na tela do cliente
create or replace function public.get_busy_slots(_business_id uuid, _date date)
returns table(start_time time, duration int) language sql stable security definer set search_path = public
as $$
  select time, duration from public.bookings
    where business_id = _business_id and date = _date and status = 'confirmed'
  union all
  select start_time, (extract(epoch from (end_time - start_time)) / 60)::int from public.time_blocks
    where business_id = _business_id and date = _date
$$;
grant execute on function public.get_busy_slots(uuid, date) to anon, authenticated;