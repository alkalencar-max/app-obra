# App Obra

Gestão de custos de obras, simples: orçamento por etapa, cronograma físico-financeiro, lançamentos e um dashboard de orçado x realizado por medição (BM).

## O que já tem

- **Login** com e-mail e senha, e cadastro da empresa no primeiro acesso.
- **Importar planilha**: lê a planilha "Centro de Custos" (.xlsx, abas `LANÇAMENTO`, `DADOS` e `BASE-CRONO GERAL`) e cria a obra com etapas, cronograma, apropriações, grupos, fornecedores, medições e lançamentos. Mostra um resumo antes de gravar.
- **Lançamentos**: lançar despesas (data, valor, fornecedor, pedido/descrição, apropriação, grupo, BM, obs, pago ou a pagar), filtrar por BM ou descrição, excluir.
- **Etapas e apropriações**: cada apropriação (Canteiro, Projetos, Chapisco e Reboco…) pertence a uma etapa do orçamento (Serviços Iniciais e Projetos, Fase Cinza…). É isso que monta o orçado x realizado sem soma manual.
- **Dashboard**: medição atual, total realizado, R$/m², pago ao empreiteiro, orçamento, saldo, previsto pelo cronograma até o mês, divergência, orçado x realizado por etapa, gasto por grupo, por apropriação e por medição, e a prova real.

- **Caixa e prova real**: transferências (entre contas, obras, pessoal, aportes, empréstimos) contam no saldo de caixa mas ficam fora do custo e do R$/m². O colaborador informa o saldo do extrato do banco com o print; o dashboard mostra saldo do app (acumulado anterior + transferências − pagos), saldo do banco e a divergência. O acumulado anterior só o administrador altera, com registro de quem e quando.

- **Boletos a pagar e baixa pelo extrato**: no lançamento, cole a linha digitável (ou leia o código de barras) e o app preenche valor e vencimento e deixa como "a pagar", com a linha pronta para copiar no app do banco. Em A pagar, envie o extrato OFX da conta da obra: o app acha os débitos com o mesmo valor perto do vencimento e dá a baixa com a data do débito.

- **Usuários e aprovação**: o administrador convida colaboradores (menu Usuários) e marca o que cada um pode alterar (orçamento, cotações e pedidos, lançamentos, contratos, cronograma). Cotações e pedidos feitos por colaborador ficam "aguardando aprovação" e só saem no PDF com a assinatura depois que o administrador aprova (menu Aprovações). As regras valem no banco, não só na tela.

Cada empresa só enxerga os próprios dados (Row Level Security no banco).

## Como colocar no ar

### 1. Banco de dados (Supabase)

1. Crie uma conta em [supabase.com](https://supabase.com) (dá para entrar com o GitHub) e um projeto novo. Região: São Paulo.
2. No projeto, abra **SQL Editor**, cole todo o conteúdo de `supabase/instalar.sql` e clique em **Run**. (É a junção dos arquivos de `supabase/migrations`, na ordem.)
3. Em **Authentication > URL Configuration**, coloque o endereço do site (ex.: `https://app-obra.vercel.app`) em **Site URL**.
4. Em **Project Settings > API Keys**, copie a **Project URL** e a **Publishable key**.

### 2. Site (Vercel)

1. Crie uma conta em [vercel.com](https://vercel.com) entrando com o GitHub.
2. **Add New > Project**, escolha o repositório `app-obra`.
3. Em **Environment Variables**, adicione `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` com os valores do passo anterior.
4. Clique em **Deploy**.

## Desenvolvimento

```bash
cp .env.example .env.local   # preencha com as chaves do Supabase
npm install
npm run dev                  # http://localhost:3000
npm test                     # testes do importador
npm run typecheck
npm run lint
```

Estrutura:

- `supabase/migrations/` tabelas, regras de acesso, visões do dashboard e a função `importar_obra`.
- `src/lib/importador.ts` leitura da planilha "Centro de Custos" (testado em `tests/`).
- `src/app/(app)/` telas logadas: obras, importar, dashboard, lançamentos, etapas e apropriações.
