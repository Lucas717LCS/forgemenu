# ForgeMenu — Cardápio digital com pedidos em tempo real
Autor: Lucas da Conceição · Produto da CSForge

## O que é
Sistema completo para restaurantes, lanchonetes e cafeterias:
- **Cardápio do cliente** (`cardapio.html`): itens, adicionais, carrinho, retirada/mesa/entrega, Pix com QR Code, acompanhamento do pedido.
- **Painel do lojista** (`painel.html`): pedidos em tempo real com som, kanban, comanda impressa, editor de cardápio, QR por mesa, relatórios e ajustes.
- **Página de venda** (`index.html`) e **demonstração lado a lado** (`demo.html`).

## Testar agora (modo demonstração)
Sem configurar nada, abra `index.html` (ou `demo.html`). Os dados ficam só no navegador. Ideal para mostrar para clientes.

## Colocar no ar
1. GitHub: envie **todos os arquivos soltos** (sem criar pastas) para um repositório.
2. Vercel: importe o repositório (nome em minúsculas) e faça o deploy.

## Pedidos de verdade (Supabase)
1. Crie um projeto em supabase.com.
2. SQL Editor > cole o conteúdo de `setup.sql` > Run.
3. Authentication > desative "Confirm email" (facilita o cadastro do lojista).
4. Em `config.js`, preencha `supabaseUrl` e `supabaseKey` (chave **anon/public**; nunca a service_role).
5. Abra `painel.html`, crie a conta do lojista e carregue o cardápio de exemplo.
6. O link do cliente aparece na aba **Mesas e QR**. Para ver a demo mesmo com Supabase, use `?demo`.

## Antes de vender
- Troque os preços dos planos em `config.js` (`planos`).
- Preencha `empresa.site` em `config.js`.
- Em Ajustes do painel, cada cliente define nome, cores, taxa, horários e chave Pix.
