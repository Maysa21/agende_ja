-- 0010 — Garante no BANCO que um negócio não tenha dois agendamentos confirmados sobrepostos.
-- Por que: o gatilho check_booking_overlap (migração 0000) consulta e depois insere; sob requisições
-- simultâneas, duas transações podem passar pela checagem ao mesmo tempo e gravar duplicado.
-- A restrição de exclusão abaixo é verificada pelo próprio índice, de forma atômica.

create extension if not exists btree_gist with schema extensions;

alter table public.bookings
  add constraint bookings_no_overlap
  exclude using gist (
    business_id with =,
    tsrange(date + time, date + time + duration * interval '1 minute', '[)') with &&
  ) where (status = 'confirmed');