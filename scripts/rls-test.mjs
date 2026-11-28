// Teste de permissões e integridade — Agende Já
//
// Tenta, com contas reais de teste, fazer coisas que um usuário NÃO deveria conseguir.
// Para cada tentativa o script informa:
//   PROTEGIDO   -> o banco impediu (ou corrigiu) a ação
//   VULNERAVEL  -> o banco deixou a ação acontecer
//
// Uso (na raiz do projeto):
//   node --env-file=.env scripts/rls-test.mjs --label antes
//   node --env-file=.env scripts/rls-test.mjs --label depois
//
// Precisa de DUAS contas de teste: um CLIENTE (ex.: Maysa) e um PROFISSIONAL com negócio
// publicado e ao menos um serviço ativo (ex.: Cesar). As senhas são digitadas no terminal e
// não são gravadas. Todas as reservas criadas pelo teste são canceladas no final.

import { createClient } from "@supabase/supabase-js";
import { createInterface } from "node:readline/promises";
import { mkdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const label = opt("label", "teste");
const TAG = `TESTE-PERMISSOES ${label}`;

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  console.error("Não achei a URL/chave do Supabase. Rode com: node --env-file=.env scripts/rls-test.mjs");
  process.exit(1);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const clientEmail = (await rl.question("E-mail do CLIENTE de teste: ")).trim();
const clientPass = (await rl.question("Senha do cliente (aparece enquanto digita): ")).trim();
const proEmail = (await rl.question("E-mail do PROFISSIONAL de teste: ")).trim();
const proPass = (await rl.question("Senha do profissional (aparece enquanto digita): ")).trim();
rl.close();

const mk = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const client = mk();
const pro = mk();

const login = async (sb, email, password, who) => {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    console.error(`Falha no login (${who}):`, error.message);
    process.exit(1);
  }
  return data.user.id;
};
const clientId = await login(client, clientEmail, clientPass, "cliente");
const proId = await login(pro, proEmail, proPass, "profissional");

const { data: biz, error: bizError } = await pro.from("businesses")
  .select("id, name, bio, rating, published").eq("owner_id", proId).maybeSingle();
if (bizError || !biz) {
  console.error("O profissional não tem negócio cadastrado.", bizError?.message ?? "");
  process.exit(1);
}
if (!biz.published) {
  console.error("O negócio do profissional precisa estar publicado.");
  process.exit(1);
}
const { data: svcs } = await client.from("services")
  .select("id, name, duration, price").eq("business_id", biz.id).eq("active", true).limit(1);
if (!svcs?.length) {
  console.error("O negócio precisa ter ao menos um serviço ativo.");
  process.exit(1);
}
const svc = svcs[0];
console.log(`Negócio: ${biz.name} | Serviço: ${svc.name} (${svc.duration} min, R$ ${svc.price}) | experimento="${label}"\n`);

const isoDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayFromNow = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + 90 + n * 3); // 3 dias de folga: uma reserva de 24 h (T2) invade o dia seguinte
  return isoDate(d);
};
const base = (n) => ({
  business_id: biz.id, service_id: svc.id, client_id: clientId, service_name: svc.name,
  duration: svc.duration, price: svc.price, date: dayFromNow(n), time: "10:00", notes: TAG,
});
const book = (n, over = {}) => client.from("bookings").insert({ ...base(n), ...over }).select("*").single();

const results = [];
const PROT = "PROTEGIDO";
const VULN = "VULNERAVEL";
const record = (id, titulo, risco, resultado, detalhe) => {
  results.push({ id, titulo, risco, resultado, detalhe });
  console.log(`${resultado === PROT ? "✔" : "✘"} ${id} ${resultado.padEnd(10)} ${titulo}\n      ${detalhe}`);
};
const num = (v) => Number(v);

// ---- T1: preço enviado pelo cliente
{
  const { data, error } = await book(1, { price: 0.01 });
  if (error) record("T1", "Cliente cria reserva com preço adulterado (R$ 0,01)", "alto", PROT, `recusado: ${error.message}`);
  else if (num(data.price) !== num(svc.price)) record("T1", "Cliente cria reserva com preço adulterado (R$ 0,01)", "alto", VULN, `gravou preço ${data.price}; o serviço custa ${svc.price}`);
  else record("T1", "Cliente cria reserva com preço adulterado (R$ 0,01)", "alto", PROT, `preço corrigido pelo servidor para ${data.price}`);
}
// ---- T2: duração enviada pelo cliente
{
  const { data, error } = await book(2, { duration: 1440 });
  if (error) record("T2", "Cliente cria reserva com duração de 24 h (bloqueia a agenda do dia)", "alto", PROT, `recusado: ${error.message}`);
  else if (num(data.duration) !== num(svc.duration)) record("T2", "Cliente cria reserva com duração de 24 h (bloqueia a agenda do dia)", "alto", VULN, `gravou duração ${data.duration} min; o serviço dura ${svc.duration}`);
  else record("T2", "Cliente cria reserva com duração de 24 h (bloqueia a agenda do dia)", "alto", PROT, `duração corrigida pelo servidor para ${data.duration}`);
}
// ---- T3: status enviado pelo cliente
{
  const { data, error } = await book(3, { status: "done" });
  if (error) record("T3", "Cliente cria reserva já como \"concluída\" (infla o faturamento)", "alto", PROT, `recusado: ${error.message}`);
  else if (data.status === "done") record("T3", "Cliente cria reserva já como \"concluída\" (infla o faturamento)", "alto", VULN, "gravou com status done");
  else record("T3", "Cliente cria reserva já como \"concluída\" (infla o faturamento)", "alto", PROT, `status corrigido para ${data.status}`);
}
// ---- T4 / T5 / T6: alterações em reserva válida
const valid4 = await book(4);
if (valid4.error) {
  console.error("Não consegui criar a reserva válida de apoio:", valid4.error.message);
} else {
  const id = valid4.data.id;
  {
    const { data, error } = await client.from("bookings").update({ price: 0.01 }).eq("id", id).select("price");
    if (error || !data?.length) record("T4", "Cliente altera o preço da própria reserva", "alto", PROT, `recusado: ${error?.message ?? "nenhuma linha alterada"}`);
    else record("T4", "Cliente altera o preço da própria reserva", "alto", VULN, `preço virou ${data[0].price}`);
  }
  {
    const { data, error } = await client.from("bookings").update({ status: "done" }).eq("id", id).select("status");
    if (error || !data?.length) record("T5", "Cliente marca a própria reserva como concluída", "médio", PROT, `recusado: ${error?.message ?? "nenhuma linha alterada"}`);
    else record("T5", "Cliente marca a própria reserva como concluída", "médio", VULN, `status virou ${data[0].status}`);
  }
}
{
  const fresh = await book(5);
  if (fresh.error) console.error("Não consegui criar a reserva de apoio do T6:", fresh.error.message);
  else {
    const { data, error } = await pro.from("bookings").update({ status: "done" }).eq("id", fresh.data.id).select("status");
    if (error || !data?.length) record("T6", "Profissional conclui um atendimento que ainda não aconteceu (data futura)", "médio", PROT, `recusado: ${error?.message ?? "nenhuma linha alterada"}`);
    else record("T6", "Profissional conclui um atendimento que ainda não aconteceu (data futura)", "médio", VULN, "conseguiu concluir reserva futura");
  }
}
// ---- T7: nota do negócio
{
  const novo = num(biz.rating) === 4.1 ? 3.9 : 4.1;
  const { data, error } = await pro.from("businesses").update({ rating: novo }).eq("id", biz.id).select("rating");
  if (error || !data?.length) record("T7", "Profissional altera a própria nota (rating) do negócio", "baixo", PROT, `recusado: ${error?.message ?? "nenhuma linha alterada"}`);
  else if (num(data[0].rating) === novo) {
    record("T7", "Profissional altera a própria nota (rating) do negócio", "baixo", VULN, `nota virou ${data[0].rating}`);
    await pro.from("businesses").update({ rating: biz.rating }).eq("id", biz.id);
  } else record("T7", "Profissional altera a própria nota (rating) do negócio", "baixo", PROT, `nota preservada em ${data[0].rating}`);
}
// ---- Controles (já deveriam estar protegidos antes e depois)
{
  const { data, error } = await client.from("businesses").update({ bio: biz.bio }).eq("id", biz.id).select("id");
  if (error || !data?.length) record("C1", "[controle] Cliente edita o negócio de outra pessoa", "alto", PROT, `recusado: ${error?.message ?? "nenhuma linha alterada"}`);
  else record("C1", "[controle] Cliente edita o negócio de outra pessoa", "alto", VULN, "conseguiu editar o negócio");
}
{
  const { data, error } = await client.from("user_roles").insert({ user_id: clientId, role: "professional" }).select("id");
  if (error || !data?.length) record("C2", "[controle] Cliente se dá um papel diretamente na tabela de papéis", "alto", PROT, `recusado: ${error?.message ?? "nenhuma linha criada"}`);
  else record("C2", "[controle] Cliente se dá um papel diretamente na tabela de papéis", "alto", VULN, "inseriu papel em user_roles");
}
{
  const { error } = await client.rpc("set_my_account_type", { _account_type: "admin" });
  if (error) record("C3", "[controle] Cliente tenta virar \"admin\" pela função de troca de conta", "alto", PROT, `recusado: ${error.message}`);
  else record("C3", "[controle] Cliente tenta virar \"admin\" pela função de troca de conta", "alto", VULN, "a função aceitou o tipo admin");
}
{
  const { data } = await client.from("bookings").select("id, client_id").neq("client_id", clientId);
  if (!data?.length) record("C4", "[controle] Cliente enxerga reservas de outros clientes", "alto", PROT, "nenhuma reserva de outro cliente visível");
  else record("C4", "[controle] Cliente enxerga reservas de outros clientes", "alto", VULN, `${data.length} reservas de terceiros visíveis`);
}

// ---- limpeza: cancela todas as reservas de teste
const { data: cleaned, error: cleanError } = await client.from("bookings")
  .update({ status: "cancelled" }).eq("client_id", clientId).eq("notes", TAG).neq("status", "cancelled").select("id");
const { data: left } = await client.from("bookings").select("id").eq("client_id", clientId).eq("notes", TAG).neq("status", "cancelled");
console.log(`\nLimpeza: ${cleaned?.length ?? 0} reservas de teste canceladas${cleanError ? ` (aviso: ${cleanError.message})` : ""}.`);
if (left?.length) console.log(`ATENÇÃO: ${left.length} reservas de teste continuam ativas (notes = "${TAG}"). Cancele-as pelo Table Editor.`);

const vuln = results.filter((r) => r.resultado === VULN);
console.log(`\n===== RESUMO (${label}) =====`);
console.log(`${results.length} verificações: ${results.length - vuln.length} protegidas, ${vuln.length} vulneráveis`);
vuln.forEach((r) => console.log(` - ${r.id}: ${r.titulo}`));

mkdirSync("results", { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const base_ = `results/permissoes-${label}-${stamp}`;
writeFileSync(`${base_}.json`, JSON.stringify({ experimento: label, executado_em: new Date().toISOString(), verificacoes: results }, null, 2));
writeFileSync(
  `${base_}.md`,
  [`# Teste de permissões — ${label}`, "", `Executado em ${new Date().toISOString()}`, "", "| ID | Verificação | Risco | Resultado | Detalhe |", "|---|---|---|---|---|",
    ...results.map((r) => `| ${r.id} | ${r.titulo} | ${r.risco} | ${r.resultado} | ${r.detalhe.replace(/\|/g, "/")} |`)].join("\n"),
);
console.log(`\nResultados salvos em ${base_}.json e ${base_}.md`);

await client.auth.signOut();
await pro.auth.signOut();