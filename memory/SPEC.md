# CS Hub — Gestão de Assinaturas (SPEC)

Painel administrativo (pt-BR, R$) para assinaturas de 3 sistemas: **CSGourmet (laranja #ea580c)**, **CSEmp (azul #2563eb)**, **CSEmite (verde #16a34a)**. Sem login (pedido do usuário: só o desenho por enquanto).

## v5
- Removido "Novo cliente" (sem cadastro de cliente pela UI; POST /clients continua na API).
- Modal de assinatura sem rolagem (860px, 2 abas): header com switches "Empresa ativa" (status ativo/cancelado=Inativo) e "Conta interna" (`internal`, fora do MRR) que salvam na hora; chip "Licença válida até" (`valid_until`).
  - Aba Assinatura: plano, valor (±%), dia de vencimento, representante, contador.
  - Aba Lançar pagamento: valor, data, forma, período (1/3/6/12 meses), validade a partir da data do pagamento ou do fim da licença atual → POST `/clients/{id}/manual-payment` (quita as N cobranças em aberto mais antigas; se não houver, cria um pagamento; atualiza `valid_until`).
- Relatórios só em PDF (reportlab, `lib/pdf.py`): `/api/export?dataset=...&format=pdf`.

## Representantes & Contadores (v4)
- Collections `representatives` (5 seed, comissão %) e `accountants` (6 escritórios seed). Client tem `rep_id` e `accountant_id` (PATCH com "" desvincula).
- `/representantes`: cards por representante (MRR, comissão, atraso, mix por sistema), carteira em sheet, relatório Excel/CSV por representante (`/api/export?dataset=representante&ref_id=`), relatório geral (`dataset=representantes`).
- `/contadores`: escritórios com clientes dentro (acordeão), novo escritório, relatório por contador (`dataset=contador&ref_id=`), editar assinatura do cliente direto ali.
- APIs: GET/POST `/representatives`, GET/POST `/accountants`, GET `/accountants/{id}`; `/clients?rep_id=&accountant_id=`.
- Logos de clientes SIMULADOS no frontend (`components/ClientAvatar.tsx`: ícone por ramo + gradiente).
- Sidebar com grupos Principal/Relacionamento, sem card "Sistemas online".

## Visual (v3)
Sidebar navy com item ativo azul + barra superior (seletor de sistema com logos, sino de inadimplentes, avatar). Tela inicial no estilo da referência do usuário: "Olá!", seletor de período, 4 KPIs com mini-gráficos, Receitas (7D/30D/90D/1A, acumulado recebido), donut de métodos de pagamento, assinaturas recentes, card "Tudo sob controle" → Financeiro.
Novos endpoints: GET `/revenue?period=7d|30d|90d|1a&system`; `/dashboard` agora inclui `trend`, `paid_rate`, `recent_clients`.

## Visual (v2)
Sidebar navy (#0b1120) + fonte Outfit; topo com 4 cards (Todos + logos oficiais CSGourmet/CSEmp/CSEmite, URLs públicas em `lib/systems.ts`) que funcionam como filtro de sistema. Visão Geral com card hero escuro de MRR.

## Páginas
- `/` Visão Geral — KPIs (MRR, ativos, inadimplência, ticket médio), cards por sistema, gráfico 12 meses, alertas de cobrança (lembrete/baixar), últimos pagamentos.
- `/cadastros` — tabela de clientes (busca, filtro status), sheet de detalhe com histórico, dialog "Ajustar assinatura" (plano, valor, dia de vencimento, status).
- `/pagamentos` — cobranças (filtro status/forma/busca), baixar como pago, enviar lembrete (MOCK — nada é enviado).
- `/financeiro` — MRR, recebido no mês, churn 6m, inadimplência, projeção 6 meses (pessimista/projetado/otimista/caixa), churn por sistema, faixas de atraso, export CSV/Excel.
- Filtro global de sistema via `?sistema=CSGourmet|CSEmp|CSEmite` (pílulas no topo). "+ Novo Cliente" no header.

## API (/api)
- GET/POST `/clients`, GET/PATCH `/clients/{id}`, GET `/clients/{id}/payments`
- GET `/payments?system&status&method&q`, POST `/payments/{id}/pay`, POST `/payments/{id}/remind` (mock)
- GET `/dashboard?system`, GET `/finance?system`, GET `/export?dataset=clientes|pagamentos|mrr&format=csv|xlsx&system`

## Dados
- Collections `clients`, `payments` (datas como strings ISO). Seed automático no boot se `clients` vazio; reset manual: `cd /app/backend && python seed.py`.
- Seed: 34 clientes (12 CSGourmet, 11 CSEmp, 11 CSEmite), histórico mensal de cobranças desde a criação de cada cliente.
- PATCH de amount/plan também atualiza cobranças `pendente` do cliente. Baixar última cobrança atrasada volta cliente para `ativo`.
