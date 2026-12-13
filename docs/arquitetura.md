# Mapa do sistema

## Visão geral

```mermaid
flowchart LR
  subgraph Voce[Você]
    P[Painel /app]
    C[Claude<br/>conector MCP]
  end
  subgraph Vercel[Vercel: tiktok-ads-console.vercel.app]
    R[Rotas /api/*<br/>src/app.js]
    M[/mcp/token<br/>src/mcp/]
    F[/feeds/token.csv<br/>público]
    W[/webhooks/sales/gateway]
  end
  subgraph Railway[Railway, depois da aprovação]
    K[worker.js<br/>fila de lotes, gasto, regra, revisão]
  end
  DB[(Supabase Postgres<br/>schema console)]
  TT[API TikTok Marketing v1.3]
  CM[TikTok Catalog Manager]
  G[Gateways de pagamento]

  P --> R
  C --> M --> R
  R --> DB
  K --> DB
  R --> TT
  K --> TT
  CM -- relê todo dia --> F --> DB
  G --> W --> DB
```

## Catálogo: do arquivo ao anúncio

```mermaid
flowchart TD
  A[CSV / TSV / XML / Google Planilhas / lista do Claude] --> B[importProducts<br/>nomes de coluna aceitos + preço BR]
  B --> V{validação}
  V -- erro --> I[guardado como inválido<br/>com o motivo]
  V -- ok --> OK[válido]
  I -- corrigir no painel ou pelo Claude --> V
  OK --> S[planilha modelo TikTok]
  OK --> FD[link de feed]
  OK -- app aprovado --> API[catalog/product/upload]
  S --> CM[Catalog Manager]
  FD --> CM
  API --> CM
  CM --> AD[campanhas de catálogo<br/>manual e Smart+]
```

## Campanhas: do modelo ao ar

```mermaid
flowchart LR
  T[Modelo] --> PV[Prévia<br/>nomes, totais, orçamento]
  PV -->|sem API| PL[Planilha: 1 linha por anúncio]
  PV -->|com API| L[Lote na fila]
  L --> WK[worker: campanha, conjunto, anúncio<br/>tudo pausado, sem duplicar]
  WK --> RV[revisão do TikTok]
  RV --> AT[Ativar tudo / só aprovados]
  AT --> SP[leitura de gasto]
  SP --> RG[regra: pausa/religa por ROI]
  VD[vendas por UTM] --> RG
```

## Onde mexer

| Quero... | Arquivo |
|---|---|
| mudar colunas ou validação de produto | `src/services/products.js` (`FIELDS`, `normalizeProduct`) |
| mudar a lógica do catálogo (importar, enviar, feed) | `src/services/catalog.js` |
| mudar o formato enviado ao TikTok (campanha, conjunto, anúncio) | `src/tiktok/payloads.js` |
| mudar a planilha de campanhas | `src/services/sheets.js` (`COLUMNS`) |
| criar uma ferramenta nova no Claude | `src/mcp/tools.js` (uma entrada em `TOOLS`) |
| criar uma rota nova | `src/app.js` |
| mudar uma tela do painel | `public/app/app.js` |
| mudar o banco | `schema.sql` (sempre idempotente), e depois `apply_migration` no Supabase |

## Rotas novas desta etapa

| Rota | O que faz |
|---|---|
| `GET /api/catalogs` | lista os catálogos, com contagem de válidos e inválidos e o link de feed |
| `POST /api/catalogs` | cria um catálogo; sem `bc_id` ele é local |
| `GET` / `PATCH` / `DELETE /api/catalogs/:id` | lê, edita ou remove um catálogo |
| `POST /api/catalogs/:id/products` | importa: `{csv \| text \| products[] \| url, mode, send}` |
| `GET /api/catalogs/:id/products?status=&q=&limit=&offset=` | lista os produtos |
| `PUT` / `DELETE /api/catalogs/:id/products/:sku` | edita ou remove um produto |
| `POST /api/catalogs/:id/products/delete` | remove em massa: `{sku_ids \| invalid \| all}` |
| `GET /api/catalogs/:id/export.csv` | planilha no modelo do TikTok |
| `GET /api/catalogs/template.csv` | planilha modelo vazia |
| `GET /api/catalogs/fields` | colunas aceitas |
| `POST /api/catalogs/:id/feed-token` | troca o link do feed |
| `GET /feeds/:token.csv` | feed público, só com produtos válidos |
| `POST /api/catalogs/:id/push` | envia pela API (liga o catálogo local ao BC) |
| `POST /api/batches/plan.csv` | planilha de campanhas antes de criar o lote |
| `GET /api/batches/:id/plan.csv` | planilha de campanhas de um lote, com os IDs |
| `POST /api/accounts` / `DELETE /api/accounts/:id` | cadastra ou remove conta manual (só para a planilha) |
| `POST /api/status-update` | liga ou pausa campanha, conjunto ou anúncio |
| `GET /api/adgroups` | conjuntos com status e gasto de hoje |
| `POST /mcp/:token` | servidor MCP |
