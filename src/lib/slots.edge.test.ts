import { describe, expect, it } from "vitest";
import { availableSlots, toMin, toTime } from "./slots";

// Expediente de 09:00 às 12:00, horários de 30 em 30 minutos.
const base = { opensAt: "09:00", closesAt: "12:00", interval: 30, busy: [] as { start_time: string; duration: number }[] };

describe("horários bloqueados e ocupados", () => {
  it("um bloqueio de 10:00 a 11:00 remove os horários dentro dele", () => {
    const r = availableSlots({ ...base, duration: 30, busy: [{ start_time: "10:00:00", duration: 60 }] });
    expect(r).toEqual(["09:00", "09:30", "11:00", "11:30"]);
  });

  it("encostar no fim de outro agendamento é permitido", () => {
    const r = availableSlots({ ...base, duration: 30, busy: [{ start_time: "09:30:00", duration: 30 }] });
    expect(r).toEqual(["09:00", "10:00", "10:30", "11:00", "11:30"]);
  });

  it("serviço que invade o bloqueio pelo fim não aparece", () => {
    // serviço de 60 min: 09:30 terminaria às 10:30, dentro do bloqueio das 10:00
    const r = availableSlots({ ...base, duration: 60, busy: [{ start_time: "10:00:00", duration: 60 }] });
    expect(r).toEqual(["09:00", "11:00"]);
  });

  it("vários intervalos ocupados fora de ordem são todos respeitados", () => {
    const r = availableSlots({
      ...base,
      duration: 30,
      busy: [
        { start_time: "11:00:00", duration: 30 },
        { start_time: "09:00:00", duration: 30 },
      ],
    });
    expect(r).toEqual(["09:30", "10:00", "10:30", "11:30"]);
  });

  it("dia inteiro bloqueado não deixa nenhum horário livre", () => {
    const r = availableSlots({ ...base, duration: 30, busy: [{ start_time: "09:00:00", duration: 180 }] });
    expect(r).toEqual([]);
  });
});

describe("limites do expediente e do horário atual", () => {
  it("serviço maior que o expediente não tem horários", () => {
    expect(availableSlots({ ...base, duration: 240 })).toEqual([]);
  });

  it("depois do fechamento, hoje não há horários", () => {
    expect(availableSlots({ ...base, duration: 30, nowMinutes: 13 * 60 })).toEqual([]);
  });

  it("o horário exato de agora não é oferecido", () => {
    const r = availableSlots({ ...base, duration: 30, nowMinutes: 9 * 60 });
    expect(r.slice(0, 2)).toEqual(["09:30", "10:00"]);
  });
});

describe("entradas inválidas", () => {
  it("intervalo zero não trava e não devolve horários", () => {
    expect(availableSlots({ ...base, interval: 0, duration: 30 })).toEqual([]);
  });

  it("duração zero ou negativa não devolve horários", () => {
    expect(availableSlots({ ...base, duration: 0 })).toEqual([]);
    expect(availableSlots({ ...base, duration: -30 })).toEqual([]);
  });
});

describe("conversão de horas", () => {
  it("converte texto em minutos e de volta", () => {
    expect(toMin("09:30:00")).toBe(570);
    expect(toTime(570)).toBe("09:30");
  });
});