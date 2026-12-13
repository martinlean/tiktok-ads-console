# Usar o console pelo Claude (MCP)

O console tem um servidor MCP. Com ele, o Claude consegue subir catálogos, montar e subir campanhas, ler gasto e vendas e ligar ou pausar o que está no ar, conversando normalmente.

## Conectar (uma vez)

1. Abra o claude.ai e vá em **Configurações → Conectores → Adicionar conector personalizado**.
2. Preencha:
   - **Nome:** Console TikTok
   - **URL:** `https://tiktok-ads-console.vercel.app/mcp/<MCP_TOKEN>`
3. Deixe o OAuth em branco. A chave já vai na URL.
4. Em cada conversa, ligue o conector no botão de ferramentas.

O valor de `MCP_TOKEN` fica nas variáveis do projeto na Vercel. Trate a URL como senha: quem tiver o link controla o console.

Para trocar a chave, mude `MCP_TOKEN` na Vercel, faça um redeploy e atualize a URL do conector. Se a variável ficar vazia, o MCP fica desligado.

Outros clientes MCP também funcionam (Claude Code, Claude Desktop). Use a mesma URL, ou `https://tiktok-ads-console.vercel.app/mcp` com o cabeçalho `Authorization: Bearer <MCP_TOKEN>`.

Exemplo no Claude Code:

```bash
claude mcp add --transport http console-tiktok https://tiktok-ads-console.vercel.app/mcp/<MCP_TOKEN>
```

## O que pedir

Alguns pedidos de exemplo:

- "Cria um catálogo Loja X e sobe esta planilha" (anexe o CSV ou cole o link do Google Planilhas).
- "Sobe os produtos deste feed: https://minhaloja.com/feed.xml"
- "Quais produtos estão com erro? Corrige as imagens usando o padrão https://cdn.loja.com/{sku}.jpg"
- "Me dá o link do feed para eu cadastrar no TikTok"
- "Monta 10 campanhas por conta nas 5 contas com os vídeos do produto X, orçamento 50 por dia". O Claude mostra a prévia antes e só cria com o seu ok.
- "Como está o dia? Quais campanhas gastaram sem vender?"
- "Pausa os conjuntos que gastaram mais de 30 sem venda". O Claude lista os conjuntos e pede confirmação.

Também há três atalhos prontos (prompts): **subir_catalogo**, **subir_campanhas** e **relatorio_do_dia**.

## Segurança

- Tudo o que gasta dinheiro pede a sua confirmação. Isso inclui `ativar_lote`, `ligar_pausar` com ENABLE e `ajustar_regras`.
- Os lotes sempre nascem pausados.
- As ferramentas passam pelas mesmas validações do painel. O Claude não tem acesso a nada que o painel não tenha.
- Tokens do TikTok nunca saem do servidor. Nenhuma ferramenta devolve tokens.
- Toda tentativa com chave errada fica registrada em Eventos.

## Ferramentas (44)

| Área | Ferramentas |
|---|---|
| Situação | `status`, `painel`, `eventos` |
| Contas | `listar_contas`, `sincronizar_conexao`, `habilitar_conta`, `adicionar_conta_manual` |
| Vídeos | `listar_videos`, `adicionar_videos`, `importar_videos_cdn`, `remover_video` |
| Modelos | `listar_modelos`, `salvar_modelo`, `remover_modelo` |
| Subida em massa | `prever_lote`, `criar_lote`, `listar_lotes`, `ver_lote`, `ativar_lote`, `refazer_erros_lote`, `cancelar_lote`, `planilha_campanhas` |
| Gestão | `listar_conjuntos`, `ligar_pausar` |
| Catálogos | `campos_do_catalogo`, `listar_catalogos`, `criar_catalogo`, `ver_catalogo`, `editar_catalogo`, `remover_catalogo`, `importar_produtos`, `listar_produtos`, `editar_produto`, `remover_produtos`, `planilha_catalogo`, `link_do_feed`, `enviar_catalogo_tiktok`, `criar_feed_tiktok`, `criar_conjunto_produtos` |
| Vendas e regras | `listar_vendas`, `listar_gateways`, `criar_gateway`, `ver_regras`, `ajustar_regras` |

## Como funciona por dentro (para escalar)

```
Claude ──POST JSON-RPC──▶ /mcp/<token> ──▶ src/mcp/server.js ──callApi()──▶ mesmas rotas /api/* do painel ──▶ banco / API do TikTok
```

- **Transporte:** Streamable HTTP sem estado. Cada POST é uma mensagem, a resposta é JSON e não há SSE. Por isso roda direto na função da Vercel.
- **Ferramentas:** ficam em `src/mcp/tools.js`. Cada uma diz qual rota chama.
- **Ferramenta nova:** crie a rota em `src/app.js`, se ainda não existir, e acrescente uma entrada em `TOOLS`. Ela passa a aparecer no Claude no próximo deploy.
- **Testes:** `npm test` testa o MCP de ponta a ponta. O servidor também foi conferido com o cliente oficial `@modelcontextprotocol/sdk`.
