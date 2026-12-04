# Evidências de evolução do MVP — Agende Já

Neste documento registro, com arquivos e commits verificáveis neste repositório, as correções e a melhoria que fiz no MVP depois do parecer técnico: **(1)** prevenção de reservas conflitantes no banco, **(2)** permissões e integridade das reservas, **(3)** uma melhoria de negócio de ponta a ponta (bloqueio de horários pelo profissional) e **(4)** ajustes de regra de negócio no app. Para as correções (1) e (2) executei um teste **antes** e outro **depois**; para a funcionalidade nova (3), que não existia antes, executei um teste do comportamento esperado.

> Todos os números abaixo vêm dos arquivos da pasta [`results/`](results/), gerados pelos scripts da pasta [`scripts/`](scripts/) contra o banco Supabase do projeto. Não estimei nenhum valor.

**Aplicação publicada:** https://agende-ja-gules.vercel.app

## 1. Ambiente e método

- **Banco.** O projeto Supabase original (criado pelo Lovable) não aparecia na minha conta do Supabase. Por isso criei um projeto novo, gratuito, na região São Paulo, e apliquei as migrações do repositório (`drizzle/migrations/0000` a `0009`), além do bucket privado `business-photos`, que as migrações não criavam. As migrações seguintes (`0010`, `0011` e `0012`) foram criadas durante a evolução do MVP.
- **Contas de teste.** Criei uma conta de cliente e uma de profissional (com negócio publicado e um serviço ativo).
- **Scripts** (Node.js com `@supabase/supabase-js`, usando as mesmas chaves públicas do app):
  - `scripts/concurrency-test.mjs` dispara vários pedidos de reserva **simultâneos** para o mesmo horário e confere quantas reservas confirmadas ficaram no banco.
  - `scripts/rls-test.mjs` tenta ações que um usuário não deveria conseguir e registra se o banco **protegeu** ou deixou passar.
  - `scripts/blocks-test.mjs` testa, direto no banco, as regras do bloqueio de horários.
- **Aplicação das migrações.** Apliquei as migrações `0010`, `0011` e `0012` manualmente no SQL Editor do Supabase e depois as salvei neste repositório. Por isso a ordem dos commits não é idêntica à ordem em que cada passo foi executado no banco.
- **Publicação.** A aplicação foi publicada na Vercel, ligada à branch `main` deste repositório.

### Como reproduzir

```bash
npm install
node --env-file=.env scripts/concurrency-test.mjs --label teste
node --env-file=.env scripts/rls-test.mjs --label teste
node --env-file=.env scripts/blocks-test.mjs --label teste
```

Os scripts pedem e-mail e senha das contas de teste (não são gravados) e, no final, cancelam ou removem o que criaram. Os resultados vão para `results/`.

## 2. Reservas conflitantes sob concorrência

**Problema.** A migração `0000` já tinha um gatilho (`check_booking_overlap`) que recusa reservas sobrepostas. Ele funciona quando os pedidos chegam um de cada vez, mas **consulta e depois grava**: dois pedidos simultâneos podem passar pela consulta ao mesmo tempo e gravar os dois.

**Correção** ([`drizzle/migrations/0010_bookings_sem_sobreposicao.sql`](drizzle/migrations/0010_bookings_sem_sobreposicao.sql)). Criei uma restrição de exclusão (`bookings_no_overlap`, com `btree_gist`) sobre o negócio e o intervalo de tempo da reserva, aplicada só às reservas `confirmed`. A verificação é feita pelo próprio índice, de forma atômica. Também fiz o app mostrar a mensagem "Este horário acabou de ser reservado" quando o banco devolve o erro `23P01`, que é o código dessa restrição.

**Experimento.** Executei 20 horários (datas diferentes) com 10 pedidos simultâneos cada, totalizando 200 pedidos por execução, para o mesmo serviço e com a mesma conta de cliente.

| Medida | Antes (0010 ausente) | Depois (0010 aplicada) |
|---|---|---|
| Pedidos | 200 | 200 |
| Reservas confirmadas no banco (esperado: 20) | **66** | **20** |
| Tentativas com duplicidade | **18 de 20** | **0 de 20** |
| Reservas extras (duplicadas) | **46** | **0** |
| Maior nº de reservas no mesmo horário | 6 | 1 |
| Pedidos recusados pelo gatilho antigo (`P0001`) | 134 | 120 |
| Pedidos recusados pela nova restrição (`23P01`) | 0 | 60 |
| Latência mediana / p95 | 77,3 ms / 223,1 ms | 73,1 ms / 154,3 ms |

Arquivos: `results/concorrencia-antes-2026-11-28T02-23-07-971Z.{json,csv}` e `results/concorrencia-depois-2026-11-28T02-28-30-289Z.{json,csv}`.

**Leitura dos resultados.** Só com o gatilho, a proteção falhou sob concorrência na maioria das tentativas. Com a restrição no banco, todas as tentativas terminaram com exatamente uma reserva. Os 60 pedidos barrados por `23P01` são os casos que o gatilho antigo teria deixado passar.

## 3. Permissões e integridade das reservas

**Problemas que encontrei ao revisar as políticas (migração `0000`).** Na criação de uma reserva, o cliente podia enviar o preço, a duração e o status que quisesse. Na atualização, cliente e profissional podiam alterar qualquer coluna. O profissional podia concluir atendimentos futuros e editar a própria nota.

**Correção** ([`drizzle/migrations/0011_bookings_permissoes.sql`](drizzle/migrations/0011_bookings_permissoes.sql)). Criei dois gatilhos no banco:
- Ao **criar** a reserva, o nome, a duração e o preço vêm sempre do serviço cadastrado, o status inicial é `confirmed`, o cliente é quem está autenticado e o horário precisa estar no futuro.
- Ao **atualizar**, só o status pode mudar: `confirmed → cancelled` (cliente ou profissional) e `confirmed → done` (somente o profissional e só depois do horário do atendimento). A nota (`rating`) do negócio é preservada pelo servidor.

**Experimento.** Fiz 7 tentativas de abuso (T1 a T7) e 4 verificações de controle (C1 a C4), com as duas contas de teste.

| ID | Tentativa | Antes | Depois |
|---|---|---|---|
| T1 | Cliente cria reserva com preço R$ 0,01 | VULNERÁVEL (gravou 0,01; o serviço custa 30) | PROTEGIDO (preço corrigido para 30) |
| T2 | Cliente cria reserva de 24 h | VULNERÁVEL (gravou 1440 min; o serviço dura 30) | PROTEGIDO (duração corrigida para 30) |
| T3 | Cliente cria reserva já concluída | VULNERÁVEL (gravou `done`) | PROTEGIDO (status corrigido para `confirmed`) |
| T4 | Cliente altera o preço da própria reserva | VULNERÁVEL (virou 0,01) | PROTEGIDO (recusado) |
| T5 | Cliente conclui a própria reserva | VULNERÁVEL | PROTEGIDO (recusado) |
| T6 | Profissional conclui atendimento futuro | VULNERÁVEL | PROTEGIDO (recusado) |
| T7 | Profissional altera a própria nota | VULNERÁVEL (virou 4,1) | PROTEGIDO (nota preservada em 5) |
| C1 | Cliente edita o negócio de outra pessoa | PROTEGIDO | PROTEGIDO |
| C2 | Cliente se dá um papel direto em `user_roles` | PROTEGIDO | PROTEGIDO |
| C3 | Cliente tenta virar `admin` pela função de troca de conta | PROTEGIDO | PROTEGIDO |
| C4 | Cliente vê reservas de outros clientes | PROTEGIDO | PROTEGIDO |

Resumo: **antes, 7 vulneráveis e 4 protegidas; depois, 0 vulneráveis e 11 protegidas.** Arquivos: `results/permissoes-antes-2026-11-28T02-54-02-124Z.{json,md}` e `results/permissoes-depois-2026-11-28T02-56-40-845Z.{json,md}`.

Os controles C2 e C3 mostram que a troca de tipo de conta não permite virar `admin`.

## 4. Melhoria de negócio: bloqueio de horários

**O que é.** O profissional pode marcar intervalos em que não atende (folga, almoço, compromisso). Nesses horários, o cliente não consegue reservar. Antes, o app não tinha como o profissional fechar a agenda em um horário específico.

**O que foi feito, de ponta a ponta:**
- **Banco** ([`drizzle/migrations/0012_bloqueio_de_horarios.sql`](drizzle/migrations/0012_bloqueio_de_horarios.sql)): tabela `time_blocks` (negócio, data, início, fim, motivo) com RLS, em que só o dono do negócio cria, vê e apaga os bloqueios do próprio negócio; restrição para o fim ser depois do início; gatilho que impede bloquear um intervalo que já tem reserva confirmada; gatilho que impede reservar um horário que encosta em um bloqueio; e a função `get_busy_slots` passou a devolver também os intervalos bloqueados.
- **Tela** (`src/components/TimeBlocks.tsx`, exibido na aba "Bloqueios" da página "Meu espaço", em `src/routes/_authenticated/estudio.tsx`, só para o profissional; primeiro o coloquei na agenda e depois o movi para o "Meu espaço", por ser uma configuração do atendimento): formulário de dia, horário inicial e final e motivo, com a lista dos bloqueios futuros e botão para remover.
- **Cliente:** os horários bloqueados somem da lista de horários disponíveis, porque o cálculo de horários livres já considerava os intervalos ocupados e a função do banco agora inclui os bloqueios.

**Verificação na tela.** Bloqueei 10:00–12:00 de um dia futuro como profissional. Na conta de cliente, a lista de horários desse dia mostrou 09:00, 09:30, 12:00, 12:30 e seguintes; os horários 10:00, 10:30, 11:00 e 11:30 não apareceram.

**Verificação no banco** (`scripts/blocks-test.mjs`, executado em 30/11/2026, com uma data 90 dias à frente e as duas contas de teste). O script tenta as ações direto no banco, sem passar pela tela:

| ID | Verificação | Esperado | Resultado |
|---|---|---|---|
| B1 | Profissional bloqueia 10:00–11:00 | aceito | OK |
| B2 | Cliente vê 10:00 (60 min) como ocupado | ocupado | OK |
| B3 | Cliente tenta reservar 10:00 (dentro do bloqueio) | recusado | OK |
| B4 | Cliente tenta reservar 09:45 (serviço de 30 min invade o bloqueio) | recusado | OK |
| B5 | Controle: cliente reserva 11:00 (logo depois do bloqueio) | aceito | OK |
| B6 | Cliente tenta criar bloqueio no negócio | recusado | OK |
| B7 | Profissional tenta bloquear 11:00–11:30, onde há reserva | recusado | OK |
| B8 | Profissional tenta bloqueio com fim antes do início | recusado | OK |

Resumo: **8 de 8 verificações OK.** Arquivos: `results/bloqueio-depois-2026-12-01T00-52-14-933Z.{json,md}` (o horário do nome do arquivo está em UTC). No final, o script remove os bloqueios e cancela a reserva de teste.

## 5. Outras correções no app

- **Faturamento do profissional** (`src/routes/_authenticated/agenda.tsx`). Passei a somar apenas as reservas com status `done`; antes o app somava toda reserva não cancelada do dia. O rótulo agora é "Faturamento (concluídos)". Essa mudança está no commit `6ea787d`, cuja mensagem ficou como "qaq" por descuido meu na hora de commitar. Esse commit também inclui a troca para o novo projeto Supabase (`.env` e `supabase/config.toml`) e o `package-lock.json` gerado pelo `npm install`.
- **Concluir só depois do horário.** Essa regra passou a valer no banco com a migração `0011` (teste T6 acima), que impede concluir reservas futuras.
- **Aplicação publicada.** Publiquei o app na Vercel (https://agende-ja-gules.vercel.app), com as variáveis do Supabase configuradas no painel da Vercel.
- **Mensagem urgente e chat** (`src/routes/_authenticated/chat.tsx`). O botão "Emergência" enviava a mensagem com um clique e o texto passava a ideia de atendimento imediato. Agora o botão se chama "Urgente", pede confirmação antes de enviar (a janela avisa que a mensagem não garante atendimento imediato), a mensagem enviada diz "preciso falar com você assim que possível" e, depois do envio, o app avisa "Mensagem urgente enviada para <nome>. Aguarde a resposta.", deixando claro para quem a mensagem foi. Também separei as telas: o menu "Chat" mostra primeiro só a lista de conversas, e a conversa abre em seguida, com uma seta para voltar à lista (antes as duas apareciam empilhadas em telas largas). Em 03/12/2026 revisei o layout para celular: o cabeçalho e o campo de mensagem ficam fixos e só as mensagens rolam, a lista ganhou busca de conversas e retirei do chat o aviso com números de emergência. Verifiquei isso manualmente no navegador; não há teste automático de interface para essa tela. Durante o teste apareceu o erro "destroy is not a function" ao enviar uma mensagem: um `useEffect` que rola a conversa para o fim devolvia um valor em vez de nada, o que o React não aceita; corrigi a linha e o erro deixou de aparecer.
- **Estados de carregamento e de erro** (`src/components/LoadError.tsx`, usado em `src/routes/p.$id.tsx`, `src/routes/_authenticated/index.tsx` e `src/routes/_authenticated/agenda.tsx`). Revisando as telas, vi que, se a busca falhasse, o app mostrava informação errada: a página do profissional mostrava todos os horários como livres, a lista mostrava "Nenhum profissional encontrado" e a agenda mostrava "Nada por aqui". Agora cada tela mostra "Carregando…" enquanto busca e, se falhar ou se não houver internet, uma caixa de aviso com o botão "Tentar de novo"; na página do profissional, os horários só aparecem depois de carregados. Na hora de confirmar uma reserva, a falta de conexão também tem mensagem em português. Testei desligando a rede no navegador (modo Offline das ferramentas do desenvolvedor) e a caixa apareceu na página do profissional. Nesse teste percebi que, sem internet, a biblioteca de buscas (TanStack Query) não gera erro: ela pausa a busca e espera; minha primeira versão só tratava o erro e por isso a caixa não apareceu, então passei a tratar também o estado pausado. Não apliquei isso às telas de chat, "Meu espaço" e "Minha conta".
- **Ajustes de layout.** No cartão de reserva da agenda do profissional, os botões (Chat, Concluir, Cancelar) ficavam ao lado do texto e o espremiam a uma palavra por linha; agora o texto tem largura mínima e os botões vão para uma linha embaixo (`src/routes/_authenticated/agenda.tsx`). No formulário de bloqueio de horários, o campo de data aparecia cortado; agora ele ocupa a linha inteira (`src/components/TimeBlocks.tsx`). Os dois problemas apareceram em capturas de tela do app durante os meus testes.
- **Erro que eu mesma causei e corrigi.** Ao testar a navegação, a página "Meu espaço" quebrou depois de abrir a Agenda. A caixa de bloqueio de horários buscava só o `id` do negócio usando o mesmo nome de busca da página "Meu espaço", que precisa do negócio completo; a página reaproveitou a busca incompleta e falhou ao ler o horário de abertura. Troquei o nome da busca em `src/components/TimeBlocks.tsx` e o erro deixou de aparecer.
- **Testes automáticos e um erro encontrado.** Adicionei `src/lib/slots.edge.test.ts` (horários ocupados e bloqueados, encostar no fim de outra reserva, dia inteiro bloqueado, limites do expediente, horário atual, entradas inválidas) e `src/lib/migrations.test.ts` (confere que as regras de `0010`, `0011` e `0012` continuam escritas nas migrações). Ao escrever os testes de entrada inválida, percebi que a função `availableSlots` ficava em repetição infinita quando o intervalo era `0` (confirmei isso rodando a função original, que não terminou). Corrigi em `src/lib/slots.ts` com uma verificação no início da função, que agora devolve lista vazia quando o intervalo ou a duração não são positivos. Resultado do `npm test` em 30/11/2026: **9 arquivos e 53 testes passando** (antes: 7 arquivos e 30 testes). Esses testes rodam sem banco; os testes de `migrations.test.ts` só conferem o texto das migrações e não substituem os scripts de integração.

## 6. Histórico de commits relevantes

| Commit | Descrição |
|---|---|
| `826e46a` | Adiciona teste de concorrência e resultados ANTES da correção |
| `74d3908` | Adiciona restrição de exclusão contra reservas sobrepostas (migração 0010) |
| `c1bd0ac` | Resultados do teste DEPOIS da correção |
| `6ea787d` | (mensagem "qaq") troca de projeto Supabase e correção do faturamento |
| `8f7c6bd` | Mostra mensagem quando a restrição de exclusão recusa a reserva |
| `6b62c9c` | Adiciona teste de permissões e resultados ANTES da correção |
| `36ab782` | Adiciona migração 0011: integridade das reservas e permissões |
| `1daad6b` | Resultados do teste de permissões DEPOIS da correção |

Os commits do bloqueio de horários (migração `0012`, tela, teste e resultados) e da publicação (link no README) estão no histórico do repositório, depois destes.

## 7. Limitações

- Executei cada experimento **uma vez**, em um banco gratuito e com contas de teste (uma de cliente e uma de profissional). Os resultados valem para esse cenário e essa carga, e não provam o comportamento do sistema em qualquer carga.
- No teste de concorrência, os 200 pedidos saíram de uma única máquina e rede, o que não reproduz a variedade de latências de usuários reais.
- Os scripts são testes de integração **manuais**: exigem credenciais de contas de teste e não rodam em integração contínua.
- As migrações `0010`, `0011` e `0012` ficam em `drizzle/migrations/`, mas eu as apliquei manualmente, e não por uma ferramenta automática de migração.
- A mensagem amigável para o erro `23P01` só aparece em colisões no mesmo instante, que não consegui reproduzir pela interface; a restrição em si foi testada pelo script.
- O bloqueio de horários é por data e intervalo; **não há bloqueio recorrente** (por exemplo, "todo dia das 12h às 13h"). Além disso, a conferência entre bloqueio e reserva é feita por gatilhos que consultam antes de gravar; eu não testei o caso de um bloqueio e uma reserva chegarem exatamente ao mesmo tempo, que é o mesmo tipo de corrida que a restrição de exclusão resolveu para reservas entre si.
- Não implementei remarcação de reservas: o cliente cancela e reserva de novo.
- Os testes de permissões e de bloqueio usam apenas duas contas e não cobrem todos os papéis e combinações possíveis.
- Não fiz testes de usabilidade com participantes.

## 8. Pendências

- Ainda não há teste automático de interface (telas) nem de permissões que rode sem banco; as permissões continuam cobertas só pelos scripts manuais.
- Levar os estados de carregamento e erro também para as telas de chat, "Meu espaço" e "Minha conta".
- Revisar acessibilidade (contraste, rótulos dos campos, uso pelo teclado). Em 03/12/2026 fiz uma revisão visual de layout, mas não uma revisão de acessibilidade.