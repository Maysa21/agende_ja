// Teste do bloqueio de horários — Agende Já
//
// Confere, direto no banco (sem passar pela tela), se as regras do bloqueio valem mesmo
// para quem tenta burlar a interface. Usa DUAS contas de teste: um PROFISSIONAL (com
// negócio publicado e um serviço ativo) e um CLIENTE.
//
// Uso (na raiz do projeto):
//   node --env-file=.env scripts/blocks-test.mjs --label depois
//
// As senhas são digitadas no terminal e não são gravadas. Tudo o que o teste cria
// (bloqueios e reserva) é removido/cancelado no final.

import { createClient } from "@supabase/supabase-js";
import { createInterface } from "node:readline/promises";
import { mkdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const i = args.indexOf("--label");
const label = i >= 0 && args[i + 1] ? args[i + 1] : "teste";

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error("Não achei a URL/chave do Supabase. Rode com: node --env-file=.env scripts/blocks-test.mjs");
  process.exit(1);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const proEmail = (await rl.question("E-mail da conta de PROFISSIONAL de teste: ")).trim();
const proPass = (await rl.question("Senha do profissional (aparece enquanto digita): ")).trim();
const cliEmail = (await rl.question("E-mail da conta de CLIENTE de teste: ")).trim();
const cliPass = (await rl.question("Senha do cliente (aparece enquanto digita): ")).trim();
rl.close();

const mk = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const pro = mk();
const cli = mk();

const a = await pro.auth.signInWithPassword({ email: proEmail, password: proPass });
if (a.error) { console.error("Falha no login do profissional:", a.error.message); process.exit(1); }
const b = await cli.auth.signInWithPassword({ email: cliEmail, password: cliPass });
if (b.error) { console.error("Falha no login do cliente:", b.error.message); process.exit(1); }
const clientId = b.data.user.id;

const { data: biz } = await pro.from("businesses").select("id, name").eq("owner_id", a.data.user.id).maybeSingle();
if (!biz) { console.error("A conta de profissional não tem negócio."); process.exit(1); }
const { data: svcs } = await pro.from("services").select("id, name, duration, price").eq("business_id", biz.id).eq("active", true).limit(1);
if (!svcs?.length) { console.error("Não achei serviço ativo."); process.exit(1); }
const svc = svcs[0];
console.log(`Negócio: ${biz.name} | Serviço: ${svc.name} (${svc.duration} min)\n`);

const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const d = new Date();
d.setDate(d.getDate() + 90); // bem no futuro, para não poluir a agenda real
const date = isoDate(d);

const tryBook = (time) =>
  cli.from("bookings").insert({
    business_id: biz.id, service_id: svc.id, client_id: clientId, service_name: svc.name,
    duration: svc.duration, price: svc.price, date, time, notes: "TESTE-BLOQUEIO",
  });

const results = [];
const check = (id, descricao, esperado, ok, detalhe) => {
  results.push({ id, descricao, esperado, resultado: ok ? "OK" : "FALHOU", detalhe: detalhe ?? "" });
  console.log(`${ok ? "OK    " : "FALHOU"}  ${id}  ${descricao}${detalhe ? "  → " + detalhe : ""}`);
};

// B1: profissional cria bloqueio 10:00–11:00
const r1 = await pro.from("time_blocks").insert({ business_id: biz.id, date, start_time: "10:00", end_time: "11:00", reason: "TESTE-BLOQUEIO" }).select("id").single();
check("B1", "Profissional bloqueia 10:00–11:00", "aceito", !r1.error, r1.error?.message);

// B2: cliente enxerga o horário como ocupado
const r2 = await cli.rpc("get_busy_slots", { _business_id: biz.id, _date: date });
const vis = (r2.data ?? []).some((x) => x.start_time.startsWith("10:00") && x.duration === 60);
check("B2", "Cliente vê 10:00 (60 min) como ocupado", "ocupado", vis, r2.error?.message);

// B3: reserva dentro do bloqueio
const r3 = await tryBook("10:00");
check("B3", "Cliente tenta reservar 10:00 (dentro do bloqueio)", "recusado", !!r3.error, r3.error?.message ?? "o banco aceitou");

// B4: reserva que invade o bloqueio pelo fim do serviço
const startBefore = svc.duration > 30 ? "09:30" : "09:45";
const r4 = await tryBook(startBefore);
const overlaps = svc.duration > (startBefore === "09:30" ? 30 : 15);
check("B4", `Cliente tenta reservar ${startBefore} (serviço invade o bloqueio)`, overlaps ? "recusado" : "aceito", overlaps ? !!r4.error : !r4.error, r4.error?.message ?? (r4.error ? "" : "aceito"));
if (!r4.error) await cli.from("bookings").update({ status: "cancelled" }).eq("client_id", clientId).eq("notes", "TESTE-BLOQUEIO").eq("time", startBefore + ":00");

// B5: controle — reserva logo depois do bloqueio
const r5 = await tryBook("11:00");
check("B5", "Controle: cliente reserva 11:00 (logo depois do bloqueio)", "aceito", !r5.error, r5.error?.message);

// B6: cliente tenta criar bloqueio no negócio
const r6 = await cli.from("time_blocks").insert({ business_id: biz.id, date, start_time: "15:00", end_time: "16:00" });
check("B6", "Cliente tenta criar bloqueio no negócio", "recusado", !!r6.error, r6.error?.message ?? "o banco aceitou");

// B7: profissional tenta bloquear por cima de uma reserva confirmada
const r7 = await pro.from("time_blocks").insert({ business_id: biz.id, date, start_time: "11:00", end_time: "11:30", reason: "TESTE-BLOQUEIO" });
check("B7", "Profissional tenta bloquear 11:00–11:30, onde há reserva", "recusado", !!r7.error, r7.error?.message ?? "o banco aceitou");

// B8: bloqueio com fim antes do início
const r8 = await pro.from("time_blocks").insert({ business_id: biz.id, date, start_time: "14:00", end_time: "13:00" });
check("B8", "Profissional tenta bloqueio com fim antes do início", "recusado", !!r8.error, r8.error?.message ?? "o banco aceitou");

// limpeza
await cli.from("bookings").update({ status: "cancelled" }).eq("client_id", clientId).eq("notes", "TESTE-BLOQUEIO").eq("status", "confirmed");
await pro.from("time_blocks").delete().eq("business_id", biz.id).eq("date", date);
await pro.auth.signOut();
await cli.auth.signOut();

const falhas = results.filter((r) => r.resultado !== "OK").length;
console.log(`\nResumo: ${results.length - falhas} de ${results.length} verificações OK.`);

mkdirSync("results", { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const base = `results/bloqueio-${label}-${stamp}`;
writeFileSync(`${base}.json`, JSON.stringify({ experimento: label, executado_em: new Date().toISOString(), data_usada: date, resultados: results }, null, 2));
const md = [
  `# Teste do bloqueio de horários — ${label}`,
  "",
  `Executado em ${new Date().toISOString()} (data usada no teste: ${date}).`,
  "",
  "| ID | Verificação | Esperado | Resultado | Detalhe |",
  "|---|---|---|---|---|",
  ...results.map((r) => `| ${r.id} | ${r.descricao} | ${r.esperado} | ${r.resultado} | ${r.detalhe.replace(/\|/g, "/")} |`),
  "",
  `**Resumo: ${results.length - falhas} de ${results.length} verificações OK.**`,
].join("\n");
writeFileSync(`${base}.md`, md);
console.log(`Resultados salvos em ${base}.json e ${base}.md`);