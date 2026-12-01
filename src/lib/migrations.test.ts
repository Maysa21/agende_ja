import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Testes de "contrato" das migrações: não precisam de banco nem de senha.
// Se alguém remover uma regra importante de uma migração, o teste falha.
// Eles NÃO provam que o banco se comporta assim; isso é feito pelos scripts em scripts/.

const sql = (file: string) =>
  readFileSync(join(process.cwd(), "drizzle", "migrations", file), "utf8").toLowerCase();

describe("migração 0010: reservas sem sobreposição", () => {
  const m = sql("0010_bookings_sem_sobreposicao.sql");
  it("usa restrição de exclusão sobre o intervalo de tempo", () => {
    expect(m).toContain("exclude using gist");
    expect(m).toContain("bookings_no_overlap");
    expect(m).toContain("tsrange");
  });
  it("vale só para reservas confirmadas", () => {
    expect(m).toContain("where (status = 'confirmed')");
  });
});

describe("migração 0011: permissões das reservas", () => {
  const m = sql("0011_bookings_permissoes.sql");
  it("define o gatilho que protege as reservas", () => {
    expect(m).toContain("create trigger bookings_guard");
  });
  it("só permite alterar o status", () => {
    expect(m).toContain("somente o status do agendamento pode ser alterado");
  });
  it("só o profissional conclui, e só depois do horário", () => {
    expect(m).toContain("somente o profissional pode concluir");
    expect(m).toContain("só é possível concluir depois do horário");
  });
  it("exige horário no futuro e serviço válido", () => {
    expect(m).toContain("escolha um horário no futuro");
    expect(m).toContain("serviço indisponível");
  });
  it("protege a nota do negócio", () => {
    expect(m).toContain("create trigger businesses_guard");
  });
});

describe("migração 0012: bloqueio de horários", () => {
  const m = sql("0012_bloqueio_de_horarios.sql");
  it("liga a segurança por linha na tabela de bloqueios", () => {
    expect(m).toContain("alter table public.time_blocks enable row level security");
  });
  it("só o dono do negócio lê, cria e apaga bloqueios", () => {
    expect(m).toContain('"owner reads blocks"');
    expect(m).toContain('"owner creates blocks"');
    expect(m).toContain('"owner deletes blocks"');
  });
  it("exige fim depois do início", () => {
    expect(m).toContain("check (end_time > start_time)");
  });
  it("impede bloquear por cima de reserva e reservar em horário bloqueado", () => {
    expect(m).toContain("create trigger time_blocks_check_trg");
    expect(m).toContain("create trigger bookings_block_check_trg");
  });
  it("mostra os bloqueios como horários ocupados ao cliente", () => {
    expect(m).toContain("union all");
    expect(m).toContain("from public.time_blocks");
  });
});