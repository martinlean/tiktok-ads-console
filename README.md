# Console TikTok Ads

Painel próprio para subir campanhas em massa no TikTok (ex.: 50 campanhas em 5 contas), catálogo manual e Smart+, ler gasto, ligar vendas aos anúncios pela UTM e pausar/religar conjuntos por ROI.

- **Painel e API**: Vercel (`api/index.js`), Node 22, sem framework.
- **Worker**: Railway (`worker.js`), roda a fila de criação, leitura de gasto, regra, revisão e alertas.
- **Banco**: Postgres (Supabase em produção).
- **Site público** para a análise do app: `/home`, `/privacy`, `/terms`, callback `/tiktok/business/callback`.

Telas: veja `docs/telas/`.

## Guias

- [Catálogos](docs/catalogos.md): subir sem a API (link de feed ou planilha) e, depois, pela API.
- [Usar pelo Claude (MCP)](docs/mcp.md): conectar o console no Claude e o que dá para pedir.
- [Mapa do sistema](docs/arquitetura.md): desenhos, rotas e onde mexer em cada coisa.

## Rodar local com o simulador (sem precisar do TikTok)

```bash
npm install
npm test            # teste de ponta a ponta: sobe simulador, servidor e worker num Postgres vazio
KEEP=1 npm test     # idem, e deixa tudo no ar em http://localhost:3100 (senha teste-123)
```

O teste **apaga o banco** de `DATABASE_URL` (padrão `postgres://console:console@localhost:5432/console`). Nunca aponte para o banco de produção.

O que o teste cobre:
- OAuth com `state` (state forjado é recusado) e token salvo criptografado.
- 50 campanhas em 5 contas, criadas pausadas, sem duplicar mesmo com resposta perdida e erros temporários (testado com 5% e 20%).
- Catálogo: CSV com `;` e vírgula decimal, conjunto de produtos, campanhas de catálogo manual e Smart+.
- Revisão (anúncio reprovado com motivo), "Ativar tudo" e "Ativar só aprovados".
- Webhook de vendas: atribuição pela UTM, duplicado, estorno, venda sem UTM, segredo errado.
- Leitura de gasto que nunca diminui; regra em modo aviso, teto de ações, fonte de vendas fora do ar, modo agir e religar após venda atrasada.

## Produção

1. **Banco** (Postgres comum; o console não usa nada específico do Supabase). Em produção está no Supabase `supabase-emerald-ocean`, área (schema) `console`, usuário próprio `console_app` (dono só dessa área; a API pública do Supabase não enxerga essas tabelas). `DATABASE_URL` usa o pooler em modo transação: `postgres://console_app.<ref>:<senha>@aws-1-us-east-1.pooler.supabase.com:6543/postgres`. Para criar as tabelas de novo: `npm run db:setup`. Teste: `/health?db=1`.
2. **Vercel**: importe o repositório; cadastre as variáveis de `.env.example`. Ligue o domínio e use-o em `PUBLIC_URL`.
3. **Railway**: novo serviço a partir do mesmo repositório, comando `npm run worker`, mesmas variáveis.
4. **TikTok**: no app da Marketing API, a Redirect URL é `PUBLIC_URL/tiktok/business/callback`. Depois da aprovação, preencha `TIKTOK_APP_ID` e `TIKTOK_APP_SECRET` (só nas variáveis, nunca no código).
5. No painel: **Conexões → Conectar TikTok**, marque todos os BCs, depois **Modelos**, **Criativos** e **Subir em massa**.

Gere os segredos com:

```bash
openssl rand -base64 48   # SESSION_SECRET
openssl rand -base64 32   # TOKEN_KEY
```

## Campos a conferir na API real

Os corpos enviados ao TikTok ficam todos em `src/tiktok/payloads.js`.

**Smart+ atualizado (obrigatório desde 1º/jan/2027).** O TikTok não cria mais campanhas manuais antigas de Vendas pelas rotas `campaign/`, `adgroup/` e `ad/create/`. O console cria tudo pelas rotas `smart_plus/...`, com dois jeitos de trabalhar:

| | Controle manual (`web`, `catalog_manual`) | Automático (`web_smart`, `catalog_smart`) |
|---|---|---|
| Orçamento | no conjunto (ou campanha, se o modelo pedir) | na campanha (CBO) |
| Público | exatamente o do modelo (`targeting_optimization_mode: MANUAL`) | ampliado pelo TikTok (`AUTOMATIC`) |
| Posicionamento | o do modelo (`PLACEMENT_TYPE_NORMAL`) ou automático | idem |
| Lance | menor custo ou custo-alvo | idem |
| Anúncio | 1 vídeo e 1 texto por anúncio, `creative_auto_add_toggle: false` | 1 anúncio por conjunto com todos os vídeos (até 50) e textos |

Campanha e conjunto levam `request_id` fixo, então repetir depois de uma queda de rede não cria em dobro. Ligar/pausar usa `smart_plus/.../status/update/` (anúncio por `smart_plus_ad_ids`) e, se o TikTok recusar, tenta a rota antiga, para objetos criados à mão.

Os campos marcados `CONFERIR` (principalmente os de catálogo: `catalog_type`, `product_source`, `product_specific_type`) não puderam ser validados sem o app aprovado. Se o TikTok recusar algum campo, dá para corrigir sem mexer no código: no modelo, em **Avançado**, o JSON `extra` é mesclado por nível (`campaign`, `adgroup`, `ad`, `creative`).

## Segurança

- Tudo nasce pausado; a regra começa desligada e em modo "só avisar".
- Tokens com AES-256-GCM (`TOKEN_KEY`). Login com bloqueio após 5 tentativas.
- Webhook de vendas exige o segredo `?s=` gerado por gateway.
- `.env` está no `.gitignore`.
