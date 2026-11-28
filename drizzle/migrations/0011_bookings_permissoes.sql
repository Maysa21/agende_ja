-- 0011 — Integridade das reservas e das permissões (RLS complementar)
--
-- Problemas corrigidos (encontrados na revisão das políticas da migração 0000):
--  1) Ao CRIAR uma reserva, o cliente podia enviar preço, duração e status à vontade
--     (ex.: preço 0, duração de 24h bloqueando a agenda do profissional, status "done").
--     Agora esses campos vêm SEMPRE do serviço cadastrado, e o status inicial é "confirmed".
--  2) Ao ATUALIZAR uma reserva, cliente e profissional podiam alterar qualquer coluna (inclusive preço).
--     Agora só o status pode mudar, e apenas por transições válidas:
--        confirmed -> cancelled  (cliente ou profissional)
--        confirmed -> done       (somente o profissional, e só depois do horário do atendimento)
--  3) O profissional podia editar a própria nota (rating). Agora a nota é preservada pelo servidor.
--
-- Chamadas internas (service_role / SQL Editor) não têm auth.uid() e ficam sem essas restrições.

create or replace function public.bookings_guard()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  now_local timestamp := (now() at time zone 'America/Fortaleza');
  svc record;
  is_owner boolean;
begin
  if caller is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.service_id is null then
      raise exception 'Escolha um serviço.' using errcode = '22023';
    end if;
    select s.name, s.duration, s.price into svc
      from public.services s
      join public.businesses b on b.id = s.business_id
     where s.id = new.service_id and s.business_id = new.business_id and s.active and b.published;
    if not found then
      raise exception 'Serviço indisponível.' using errcode = '22023';
    end if;
    new.service_name := svc.name;
    new.duration     := svc.duration;
    new.price        := svc.price;
    new.status       := 'confirmed';
    new.client_id    := caller;
    new.notes        := left(coalesce(new.notes, ''), 500);
    if (new.date + new.time) <= now_local then
      raise exception 'Escolha um horário no futuro.' using errcode = '22023';
    end if;
    return new;
  end if;

  -- UPDATE: somente o status pode mudar
  if (new.business_id, new.service_id, new.client_id, new.service_name, new.duration, new.price, new.date, new.time, new.notes)
     is distinct from
     (old.business_id, old.service_id, old.client_id, old.service_name, old.duration, old.price, old.date, old.time, old.notes) then
    raise exception 'Somente o status do agendamento pode ser alterado.' using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if old.status <> 'confirmed' then
      raise exception 'Este agendamento já foi finalizado.' using errcode = '42501';
    end if;
    if new.status = 'cancelled' then
      null; -- cliente ou profissional (a RLS já limita aos participantes)
    elsif new.status = 'done' then
      is_owner := exists (select 1 from public.businesses b where b.id = old.business_id and b.owner_id = caller);
      if not is_owner then
        raise exception 'Somente o profissional pode concluir o atendimento.' using errcode = '42501';
      end if;
      if (old.date + old.time) > now_local then
        raise exception 'Só é possível concluir depois do horário do atendimento.' using errcode = '22023';
      end if;
    else
      raise exception 'Status inválido.' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists bookings_guard on public.bookings;
create trigger bookings_guard before insert or update on public.bookings
  for each row execute function public.bookings_guard();

create or replace function public.businesses_guard()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.rating := 5;
  else
    new.rating := old.rating;
  end if;
  return new;
end $$;

drop trigger if exists businesses_guard on public.businesses;
create trigger businesses_guard before insert or update on public.businesses
  for each row execute function public.businesses_guard();