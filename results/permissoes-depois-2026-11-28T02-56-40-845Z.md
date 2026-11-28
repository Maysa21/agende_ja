# Teste de permissões — depois

Executado em 2026-11-28T02:56:40.847Z

| ID | Verificação | Risco | Resultado | Detalhe |
|---|---|---|---|---|
| T1 | Cliente cria reserva com preço adulterado (R$ 0,01) | alto | PROTEGIDO | preço corrigido pelo servidor para 30 |
| T2 | Cliente cria reserva com duração de 24 h (bloqueia a agenda do dia) | alto | PROTEGIDO | duração corrigida pelo servidor para 30 |
| T3 | Cliente cria reserva já como "concluída" (infla o faturamento) | alto | PROTEGIDO | status corrigido para confirmed |
| T4 | Cliente altera o preço da própria reserva | alto | PROTEGIDO | recusado: Somente o status do agendamento pode ser alterado. |
| T5 | Cliente marca a própria reserva como concluída | médio | PROTEGIDO | recusado: Somente o profissional pode concluir o atendimento. |
| T6 | Profissional conclui um atendimento que ainda não aconteceu (data futura) | médio | PROTEGIDO | recusado: Só é possível concluir depois do horário do atendimento. |
| T7 | Profissional altera a própria nota (rating) do negócio | baixo | PROTEGIDO | nota preservada em 5 |
| C1 | [controle] Cliente edita o negócio de outra pessoa | alto | PROTEGIDO | recusado: nenhuma linha alterada |
| C2 | [controle] Cliente se dá um papel diretamente na tabela de papéis | alto | PROTEGIDO | recusado: new row violates row-level security policy for table "user_roles" |
| C3 | [controle] Cliente tenta virar "admin" pela função de troca de conta | alto | PROTEGIDO | recusado: Tipo de conta inválido. |
| C4 | [controle] Cliente enxerga reservas de outros clientes | alto | PROTEGIDO | nenhuma reserva de outro cliente visível |