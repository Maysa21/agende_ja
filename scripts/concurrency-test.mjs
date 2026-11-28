// Teste de concorrência de reservas — Agende Já
//
// Dispara N pedidos SIMULTÂNEOS de reserva para o MESMO horário e confere, no banco,
// quantas reservas confirmadas realmente foram gravadas. Repete em várias datas (tentativas).
// Resultado esperado de um sistema correto: exatamente 1 confirmada por tentativa.
//
// Uso (na raiz do projeto, depois do npm install):
//   node --env-file=.env scripts/concurrency-test.mjs --label antes
//   node --env-file=.env scripts/concurrency-test.mjs --label depois
//
// Opções:  --label <texto>       nome do experimento (antes/depois)         [padrão: teste]
//          --trials <n>          número de tentativas (datas diferentes)    [padrão: 20]
//          --concurrency <n>     pedidos simultâneos por tentativa          [padrão: 10]
//          --business <uuid>     negócio a usar (senão, o primeiro publicado)
//          --keep                não cancela as reservas de teste no final
//
// A senha é digitada no terminal e não é gravada em nenhum arquivo.
// Use somente uma conta de CLIENTE de teste.

import { createClient } from "@supabase/supabase-js";
import { createInterface } from "node:readline/promises";
import { mkdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const label = opt("label", "teste");
const trials = Number(opt("trials", 20));
const concurrency = Number(opt("concurrency", 10));
const keep = args.includes("--keep");
const TIME = "10:00";
const TAG = `TESTE-CONCORRENCIA ${label}`;

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error("Não achei a URL/chave do Supabase. Rode com: node --env-file=.env scripts/concurrency-test.mjs");
  process.exit(1);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const email = process.env.TEST_EMAIL || (await rl.question("E-mail da conta de CLIENTE de teste: ")).trim();
const password = process.env.TEST_PASSWORD || (await rl.question("Senha (aparece enquanto digita): ")).trim();
rl.close();

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: auth, error: authError } = await supabase.auth.signInWithPassword({ email, password });
if (authError) {
  console.error("Falha no login:", authError.message);
  process.exit(1);
}
const userId = auth.user.id;

// negócio e serviço usados no teste
let businessId = opt("business", null);
if (!businessId) {
  const { data: list, error } = await supabase.from("businesses").select("id, name").eq("published", true).limit(1);
  if (error || !list?.length) {
    console.error("Não encontrei negócio publicado.", error?.message ?? "");
    process.exit(1);
  }
  businessId = list[0].id;
  console.log(`Negócio: ${list[0].name} (${businessId})`);
}
const { data: services, error: svcError } = await supabase
  .from("services").select("id, name, duration, price").eq("business_id", businessId).eq("active", true).limit(1);
if (svcError || !services?.length) {
  console.error("Não encontrei serviço ativo nesse negócio.", svcError?.message ?? "");
  process.exit(1);
}
const service = services[0];
console.log(`Serviço: ${service.name} (${service.duration} min) | tentativas=${trials} | simultâneos=${concurrency} | experimento="${label}"\n`);

const isoDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const start = new Date();
start.setDate(start.getDate() + 60); // bem no futuro, para não poluir a agenda real

const rows = [];
const allLatencies = [];
const errorKinds = new Map();

for (let t = 0; t < trials; t++) {
  const d = new Date(start);
  d.setDate(start.getDate() + t);
  const date = isoDate(d);

  const attempt = async () => {
    const t0 = performance.now();
    const { error } = await supabase.from("bookings").insert({
      business_id: businessId,
      service_id: service.id,
      client_id: userId,
      service_name: service.name,
      duration: service.duration,
      price: service.price,
      date,
      time: TIME,
      notes: TAG,
    });
    return { ok: !error, ms: performance.now() - t0, code: error?.code ?? null, message: error?.message ?? null };
  };

  const results = await Promise.all(Array.from({ length: concurrency }, attempt));
  const accepted = results.filter((r) => r.ok).length;
  results.forEach((r) => {
    allLatencies.push(r.ms);
    if (!r.ok) {
      const k = `${r.code ?? "?"}: ${r.message}`;
      errorKinds.set(k, (errorKinds.get(k) ?? 0) + 1);
    }
  });

  // o que realmente ficou no banco para esse horário
  const { data: stored, error: readError } = await supabase
    .from("bookings").select("id").eq("business_id", businessId).eq("date", date).eq("time", TIME)
    .eq("status", "confirmed").eq("notes", TAG);
  if (readError) {
    console.error("Erro ao ler o banco:", readError.message);
    process.exit(1);
  }
  const confirmed = stored.length;
  rows.push({ tentativa: t + 1, data: date, aceitas_pela_api: accepted, recusadas: concurrency - accepted, confirmadas_no_banco: confirmed, duplicidade: confirmed > 1 });
  console.log(`tentativa ${String(t + 1).padStart(2)}  ${date}  aceitas=${accepted}  recusadas=${concurrency - accepted}  confirmadas no banco=${confirmed}${confirmed > 1 ? "  <-- DUPLICIDADE" : ""}`);
}

const sorted = [...allLatencies].sort((a, b) => a - b);
const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
const withDup = rows.filter((r) => r.duplicidade).length;
const extra = rows.reduce((s, r) => s + Math.max(0, r.confirmadas_no_banco - 1), 0);
const summary = {
  experimento: label,
  executado_em: new Date().toISOString(),
  tentativas: trials,
  pedidos_simultaneos_por_tentativa: concurrency,
  total_de_pedidos: trials * concurrency,
  tentativas_com_duplicidade: withDup,
  reservas_duplicadas_extras: extra,
  tentativas_sem_nenhuma_reserva: rows.filter((r) => r.confirmadas_no_banco === 0).length,
  latencia_ms: { mediana: +pct(50).toFixed(1), p95: +pct(95).toFixed(1), maxima: +sorted.at(-1).toFixed(1) },
  erros_recebidos: Object.fromEntries(errorKinds),
};

console.log("\n===== RESUMO =====");
console.log(JSON.stringify(summary, null, 2));

mkdirSync("results", { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const base = `results/concorrencia-${label}-${stamp}`;
writeFileSync(`${base}.json`, JSON.stringify({ summary, tentativas: rows }, null, 2));
writeFileSync(
  `${base}.csv`,
  ["tentativa,data,aceitas_pela_api,recusadas,confirmadas_no_banco,duplicidade", ...rows.map((r) => Object.values(r).join(","))].join("\n"),
);
console.log(`\nResultados salvos em ${base}.json e ${base}.csv`);

if (!keep) {
  const { error } = await supabase.from("bookings").update({ status: "cancelled" })
    .eq("client_id", userId).eq("notes", TAG).eq("status", "confirmed");
  console.log(error ? `Aviso: não consegui cancelar as reservas de teste (${error.message})` : "Reservas de teste canceladas.");
}
await supabase.auth.signOut();