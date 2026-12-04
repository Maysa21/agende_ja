# Agende Já

Aplicativo web/mobile de agendamento de serviços para profissionais autônomos e pequenos estabelecimentos. O profissional cadastra seu espaço, seus serviços e seus horários de atendimento; o cliente procura um profissional, escolhe um serviço e reserva um horário livre. Cliente e profissional também podem trocar mensagens, inclusive marcadas como urgentes.

**Aplicação publicada:** https://agende-ja-gules.vercel.app

> No plano gratuito, o Supabase pausa projetos sem uso. Se o app não responder, o banco pode estar pausado e precisa ser restaurado no painel do Supabase.

> **Evidências de evolução do MVP:** veja [`EVIDENCIAS.md`](EVIDENCIAS.md). Ele reúne os testes executados antes e depois de cada correção (concorrência de reservas e permissões), com os resultados em [`results/`](results/) e os commits correspondentes.

## Como o projeto foi feito

A primeira versão foi gerada no Lovable. A evolução posterior (correções no banco, testes, evidências e documentação) foi feita no repositório, com apoio de assistentes de IA (Claude e ChatGPT). As correções de banco e os testes descritos em `EVIDENCIAS.md` foram executados por mim contra o meu projeto Supabase.

## Funcionalidades

- Cadastro com nome e sobrenome, login com e-mail e senha e mensagens de autenticação em português. Dois perfis: **cliente** e **profissional**, com confirmação antes da troca de tipo de conta.
- **Profissional:** cadastro do espaço (nome, categoria, endereço, horário de funcionamento, dias de atendimento, foto com editor de enquadramento e link do Google Maps), cadastro de serviços (nome, duração, preço), agenda com reservas, cancelamento e conclusão de atendimentos, faturamento dos atendimentos concluídos e **bloqueio de horários** em "Meu espaço" (folgas, almoço, compromissos), que somem da lista de horários livres do cliente.
- **Cliente:** busca por nome, categoria ou local (sem distinção de acentos), filtros de categoria em uma linha com rolagem horizontal, perfil do estabelecimento e agendamento progressivo: serviço → data → horário → resumo e confirmação. A tela rola automaticamente para a próxima etapa e limpa escolhas dependentes quando o serviço ou a data muda. A agenda apresenta próximos horários, filtro de hoje, histórico e cancelamento.
- **Chat** entre cliente e profissional: primeiro a lista de conversas, depois a conversa. O cliente pode marcar uma mensagem como **urgente** (com confirmação antes de enviar); a tela avisa que isso **não garante atendimento imediato**; a lista permite buscar conversas, e a tela mantém cabeçalho e campo de mensagem fixos. O acesso para iniciar conversa a partir de uma reserva fica na Agenda, não na página do estabelecimento.
- Conta organizada em seções de dados pessoais, segurança e exclusão, com foto pessoal ajustável, compartilhada entre os tipos de conta e exibida no cabeçalho. Exclusão da própria conta, com limpeza dos dados associados.

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Interface | React 19, TypeScript, TanStack Start e Router, TanStack Query, Tailwind CSS 4, componentes Radix/shadcn |
| Backend | Supabase: Auth, Postgres, Storage e Realtime |
| Hospedagem | Vercel (aplicação) e Supabase (banco) |
| Testes | Vitest (unitários) e três scripts de integração em `scripts/` |
| Mobile | Configuração do Capacitor (Android) em `capacitor.config.ts` e `mobile/`; não foi validada nesta etapa |

## Arquitetura

```
Navegador (React)
   │  supabase-js (chave publishable + sessão do usuário)
   ▼
Supabase
   ├─ Auth ─────────── cria o usuário; um gatilho cria perfil e papel (client/professional)
   ├─ Postgres ─────── tabelas + RLS + gatilhos + restrições (regras de negócio)
   ├─ Storage ──────── bucket privado `business-photos` (URLs assinadas)
   └─ Realtime ─────── mensagens do chat
Funções de servidor (TanStack Start)
   └─ operações que precisam de privilégio (excluir conta, gerar URL assinada de foto)
```

**O que é garantido na interface e o que é garantido no banco.** A interface esconde horários já ocupados e oculta ações indevidas, mas isso é só conveniência. As garantias que importam ficam no banco:

| Regra | Onde é garantida |
|---|---|
| Um negócio não pode ter duas reservas confirmadas sobrepostas | Restrição de exclusão `bookings_no_overlap` (migração `0010`); gatilho `check_booking_overlap` dá a mensagem amigável nos casos sequenciais |
| Preço, duração, nome e status inicial da reserva vêm do serviço cadastrado | Gatilho `bookings_guard` (migração `0011`) |
| Só o status da reserva pode mudar (`cancelled` por cliente ou profissional; `done` só pelo profissional e só depois do horário) | Gatilho `bookings_guard` |
| Cada usuário só lê e altera os próprios dados | Políticas RLS em todas as tabelas |
| Ninguém se dá o papel `admin` | Sem permissão de escrita em `user_roles`; função `set_my_account_type` aceita só `client` e `professional` |
| A nota (`rating`) do negócio não é editável pelo dono | Gatilho `businesses_guard` |
| Só o dono do negócio cria e apaga bloqueios de horário; não se bloqueia horário que já tem reserva, nem se reserva horário bloqueado | RLS e gatilhos de `time_blocks` e `bookings` (migração `0012`) |

### Modelo de dados (resumo)

| Tabela | Conteúdo |
|---|---|
| `profiles` | nome e telefone do usuário (1:1 com `auth.users`) |
| `user_roles` | papel do usuário: `client`, `professional` (e `admin`, não atribuível pela interface) |
| `businesses` | espaço do profissional (um por dono): horário, dias, intervalo, foto, publicado |
| `services` | serviços do espaço: nome, duração, preço, ativo |
| `bookings` | reservas: negócio, serviço, cliente, data, hora, duração, preço, status (`confirmed`, `cancelled`, `done`) |
| `messages` | mensagens entre cliente e negócio, com marca de urgente |
| `time_blocks` | bloqueios de horário do profissional: negócio, data, início, fim e motivo |

O esquema completo está em [`drizzle/migrations/`](drizzle/migrations/) (`0000` a `0012`).

## Como rodar

Requisitos: Node.js 20.6 ou superior e uma conta no Supabase.

### 1. Instalar e abrir o app

```bash
npm install
npm run dev
```

O app abre em `http://localhost:8080`.

### 2. Configurar o banco

O arquivo `.env` do repositório aponta para o projeto Supabase usado no desenvolvimento e contém apenas a URL e a chave **publishable**, que são públicas por natureza. Para usar o seu próprio projeto:

1. Crie um projeto no Supabase.
2. No **SQL Editor**, rode as migrações de `drizzle/migrations/` em ordem (`0000` a `0012`).
3. Crie o bucket privado de fotos (as migrações criam só as políticas):
   ```sql
   insert into storage.buckets (id, name, public)
   values ('business-photos', 'business-photos', false)
   on conflict (id) do nothing;
   ```
4. Em **Project Settings → API**, copie a URL e a chave publishable para `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` (e também `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`) no `.env`. Atualize o `project_id` em `supabase/config.toml`.
5. Para testes, desative **Confirm email** em *Authentication → Sign In / Providers → Email*, para as contas de teste entrarem direto.

Funções que precisam de privilégio de servidor (exclusão de conta e URL assinada de foto) usam `SUPABASE_SERVICE_ROLE_KEY`. Essa chave **não** está no repositório e nunca deve ser comitada; defina-a apenas no ambiente local.

### 3. Publicação

A aplicação publicada na Vercel está ligada a este repositório (branch `main`): cada `git push` gera uma nova versão automaticamente. As variáveis `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` estão configuradas no painel da Vercel. A chave `SUPABASE_SERVICE_ROLE_KEY` não está configurada na publicação; por isso, na versão publicada, exclusão de conta e URL assinada de foto podem não funcionar.

## Testes

### Testes unitários (Vitest)

```bash
npm test
```

Último resultado registrado, da execução de 30/11/2026 (anterior à revisão visual de 03/12/2026): **9 arquivos e 53 testes passando**. Cobrem o cálculo de horários livres (incluindo horários ocupados e bloqueados, limites do expediente, horário atual e entradas inválidas), conta, fotos do espaço, exclusão de conta, link do mapa, navegação e roteamento. Também há testes que conferem se as regras importantes continuam escritas nas migrações (`src/lib/migrations.test.ts`).

Esses testes rodam sem banco e sem senha. Eles **não** provam o comportamento do banco sob concorrência nem as permissões; isso é coberto pelos scripts abaixo.

### Testes de integração contra o banco (`scripts/`)

Exigem duas contas de teste (um cliente e um profissional com negócio publicado e um serviço ativo). As senhas são digitadas no terminal e não são gravadas. As reservas criadas são canceladas no final.

```bash
# 20 horários x 10 pedidos simultâneos por horário
node --env-file=.env scripts/concurrency-test.mjs --label teste

# 7 tentativas de abuso + 4 verificações de controle
node --env-file=.env scripts/rls-test.mjs --label teste

# 8 verificações das regras do bloqueio de horários
node --env-file=.env scripts/blocks-test.mjs --label teste
```

Os resultados são salvos em `results/`. Os números da execução antes e depois das correções estão em [`EVIDENCIAS.md`](EVIDENCIAS.md).

## Validação da revisão de 03/12/2026

A revisão de interface está registrada em commits da branch `main`. A Vercel informou publicação bem-sucedida do commit [`d82d6d6`](https://github.com/Maysa21/agende_ja/commit/d82d6d617da5cb6267c9d9a6b1f3723b876ea4dd). Isso comprova o status da publicação, não a execução de testes funcionais. Os resultados históricos permanecem em `results/`; ainda é necessário executar novamente `npm test` e validar os fluxos completos da versão atual. O roteiro está em [EVIDENCIAS.md](EVIDENCIAS.md).

## Limitações conhecidas

- Os scripts de integração são manuais e dependem de credenciais; não rodam em integração contínua.
- Os testes de concorrência foram executados uma vez, em banco gratuito, com 10 pedidos simultâneos por horário; não representam todas as cargas possíveis.
- As migrações são aplicadas manualmente no SQL Editor; não há pipeline de migração automática.
- O banco está no plano gratuito do Supabase e pode ser pausado por inatividade.
- Os avisos de carregamento e de erro de rede (com "Tentar de novo") existem na lista de profissionais, na página do profissional e na agenda; o chat tem indicação de carregamento, mas o tratamento uniforme de falhas nas telas de chat, "Meu espaço" e "Minha conta" ainda precisa de revisão.
- A acessibilidade (contraste, rótulos, teclado) ainda não foi revisada.
- O bloqueio de horários é por data e intervalo (não há bloqueio recorrente), e não há remarcação de reservas: o cliente cancela e reserva de novo.
- O empacotamento mobile com Capacitor está configurado, mas não foi validado.
- Não foram feitos testes de usabilidade com participantes.
- A foto pessoal é armazenada como JPEG reduzido em metadados do Supabase Auth (`personal_avatar`), não no bucket de fotos comerciais; o impacto no tamanho da sessão e a persistência entre dispositivos ainda precisam de validação.
- O botão de conversa foi removido do perfil do estabelecimento; isso é uma alteração de interface, não uma nova política de autorização do chat.
- A seleção de datas mostra os próximos 14 dias de funcionamento; a disponibilidade efetiva de horários é consultada após a escolha da data.
- A interface foi desenhada para largura de celular e aparece como uma coluna estreita em telas grandes.

## Estrutura do repositório

```
src/routes/          telas (login, busca, página do profissional, agenda, chat, conta, meu espaço)
src/lib/             regras e utilitários (horários livres, conta, fotos, mapa) e seus testes
src/integrations/    clientes e middlewares do Supabase
drizzle/migrations/  esquema e regras do banco (0000 a 0012)
scripts/             testes de integração: concorrência, permissões e bloqueio de horários
results/             resultados dos testes (antes e depois das correções)
EVIDENCIAS.md        evidências de evolução do MVP
```