// Ferramentas do MCP. Cada uma chama uma rota do próprio console (a mesma que o painel usa), então
// tudo o que o painel faz o Claude também faz, com as mesmas validações. Para acrescentar uma ferramenta:
// uma entrada nesta lista (nome, descrição, parâmetros, rota). Nada mais.

const S = {
  str: (description, extra = {}) => ({ type: 'string', description, ...extra }),
  num: (description, extra = {}) => ({ type: 'number', description, ...extra }),
  int: (description, extra = {}) => ({ type: 'integer', description, ...extra }),
  bool: (description) => ({ type: 'boolean', description }),
  arr: (items, description) => ({ type: 'array', items, description }),
  obj: (properties = {}, required = [], description) => ({ type: 'object', properties, ...(required.length ? { required } : {}), ...(description ? { description } : {}) }),
};
const enc = encodeURIComponent;
const qs = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v)); const s = p.toString(); return s ? `?${s}` : ''; };

const TEMPLATE_CONFIG_HELP = `config do modelo (JSON):
- product: texto que entra no nome como {produto}
- naming: { campaign, adgroup, ad } padrões de nome. Variáveis: {produto} {data} {lote} {conta} {conta_id} {n} {c} {campanha} {g} {conjunto} {a} {video}. Padrão: "{produto}_{data}_L{lote}_{conta}_{n}", "{campanha}_cj{g}", "{conjunto}_ad{a}". Nomes precisam ser únicos.
- budget: { level: "adgroup" (ABO) | "campaign" (CBO), mode: "BUDGET_MODE_DAY", amount: número na moeda da conta }
- optimization_event: SHOPPING (compra) | ON_WEB_ORDER | INITIATE_ORDER | ON_WEB_CART | FORM | LANDING_PAGE_VIEW
- bid: { type: "BID_TYPE_NO_BID" | "BID_TYPE_CUSTOM", amount? }
- schedule: { start?: "AAAA-MM-DDTHH:MM" } (vazio = 10 min depois de criar; tudo nasce pausado)
- pixel: { mode: "first" | "name", name? } (só a pré-seleção no lote: o pixel de cada conta é escolhido pelo usuário ao criar o lote)
- targeting: { location_ids: ["3469034"] (Brasil), gender: GENDER_UNLIMITED|GENDER_FEMALE|GENDER_MALE, age_groups: [AGE_18_24, AGE_25_34, AGE_35_44, AGE_45_54, AGE_55_100] (vazio = todas) }
- placements: "auto" ou ["PLACEMENT_TIKTOK"]
- identity: { display_name } nome que aparece no anúncio (usa ou cria a identidade)
- ad: { call_to_action: SHOP_NOW|LEARN_MORE|ORDER_NOW|BUY_NOW|SIGN_UP|..., landing_page_url, utm: true (UTMs com IDs para atribuir vendas), texts: ["texto 1", "texto 2"] (alterna) }
- catalog (tipos de catálogo): { catalog_id (do TikTok), bc_id, product_set_id? }
- extra: { campaign?, adgroup?, ad?, creative? } campos enviados ao TikTok por cima do que o sistema monta`;

const BATCH_INPUT = S.obj({
  template_id: S.int('ID do modelo (listar_modelos)'),
  advertiser_ids: S.arr(S.str('ID da conta'), 'contas onde subir (listar_contas)'),
  video_ids: S.arr(S.int('ID do vídeo'), 'vídeos da biblioteca (listar_videos). Obrigatório, menos no modelo de anúncio de catálogo (catalog_ads/catalog_ads_smart), que usa o vídeo de cada produto do catálogo'),
  campaigns_per_account: S.int('campanhas por conta (1 a 500)'),
  adgroups_per_campaign: S.int('conjuntos por campanha (1 a 50), padrão 1'),
  ads_per_adgroup: S.int('anúncios por conjunto (1 a 20), padrão 1'),
  distribution: S.str('rotate = vídeos se revezam entre os conjuntos; all = todos os vídeos em cada conjunto', { enum: ['rotate', 'all'] }),
  product: S.str('nome do produto (entra no nome das campanhas)'),
  name: S.str('nome do lote'),
  pixels: { type: 'object', additionalProperties: { type: 'string' }, description: 'pixel de cada conta: { "advertiser_id": "pixel_id" }. Obrigatório em criar_lote para todas as contas. Veja os pixels de cada conta em conferir_contas e pergunte ao usuário qual usar; nunca escolha sozinho.' },
}, ['template_id', 'advertiser_ids', 'campaigns_per_account']);

const RO = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };
const DESTR = { readOnlyHint: false, destructiveHint: true, openWorldHint: true };

export const TOOLS = [
  /* ---------- Situação ---------- */
  { name: 'status', title: 'Situação do console', annotations: RO,
    description: 'Mostra se a API do TikTok está ligada (app aprovado), quantas contas, vídeos, modelos e itens na fila existem, o dia de hoje (São Paulo) e os tipos de modelo. Comece por aqui.',
    input: S.obj(), call: () => ['GET', '/api/status'] },
  { name: 'painel', title: 'Gasto, vendas e ROAS', annotations: RO,
    description: 'Gasto, vendas atribuídas, receita, ROAS e CPA por conta, campanha ou conjunto num período (datas no fuso de São Paulo). Inclui totais e série de 14 dias.',
    input: S.obj({ from: S.str('data inicial AAAA-MM-DD (padrão hoje)'), to: S.str('data final AAAA-MM-DD'), level: S.str('agrupamento', { enum: ['account', 'campaign', 'adgroup'] }) }),
    call: (a) => ['GET', `/api/overview${qs(a)}`] },
  { name: 'eventos', title: 'Registro de eventos', annotations: RO,
    description: 'Últimos 200 eventos do sistema (erros de API, lotes, regras, catálogo, vendas). Use para investigar problemas.',
    input: S.obj(), call: () => ['GET', '/api/events'] },

  /* ---------- Contas ---------- */
  { name: 'listar_contas', title: 'Contas e BCs', annotations: RO,
    description: 'Lista as conexões com o TikTok, os Business Centers (bc_id) e as contas de anúncio (advertiser_id, nome, moeda, fuso, status, se está habilitada no console).',
    input: S.obj(), call: () => ['GET', '/api/connections'] },
  { name: 'sincronizar_conexao', title: 'Reler contas do TikTok', annotations: WRITE,
    description: 'Relê do TikTok os BCs e contas de uma conexão (connection_id em listar_contas).',
    input: S.obj({ connection_id: S.int('ID da conexão') }, ['connection_id']), call: (a) => ['POST', `/api/connections/${a.connection_id}/sync`] },
  { name: 'habilitar_conta', title: 'Usar ou não uma conta', annotations: WRITE,
    description: 'Liga ou desliga uma conta de anúncio no console (contas desligadas não entram em leitura de gasto nem regras).',
    input: S.obj({ advertiser_id: S.str('ID da conta'), enabled: S.bool('true para usar') }, ['advertiser_id', 'enabled']),
    call: (a) => ['PATCH', `/api/accounts/${enc(a.advertiser_id)}`, { enabled: a.enabled }] },

  { name: 'adicionar_conta_manual', title: 'Cadastrar conta à mão', annotations: WRITE,
    description: 'Cadastra uma conta de anúncio sem conexão (ID e nome), só para montar a planilha_campanhas antes do app do TikTok ser aprovado. Lotes pela API recusam contas manuais.',
    input: S.obj({ advertiser_id: S.str('ID da conta de anúncio'), name: S.str('nome'), currency: S.str('moeda (padrão BRL)'), timezone: S.str('fuso (padrão America/Sao_Paulo)') }, ['advertiser_id', 'name']),
    call: (a) => ['POST', '/api/accounts', a] },

  /* ---------- Criativos ---------- */
  { name: 'listar_videos', title: 'Biblioteca de vídeos', annotations: RO,
    description: 'Vídeos da biblioteca (id, nome, link) e em quais contas cada um já subiu.',
    input: S.obj(), call: () => ['GET', '/api/videos'] },
  { name: 'adicionar_videos', title: 'Adicionar vídeos por link', annotations: WRITE,
    description: 'Adiciona vídeos à biblioteca por link público de MP4 (um ou vários). Eles sobem para cada conta sozinhos no primeiro lote.',
    input: S.obj({ urls: S.arr(S.str('link https do MP4'), 'links dos vídeos'), name: S.str('nome (só quando é um vídeo)') }, ['urls']),
    call: (a) => ['POST', '/api/videos', { urls: a.urls.join('\n'), name: a.name }] },
  { name: 'importar_videos_cdn', title: 'Importar vídeos do CDN', annotations: WRITE,
    description: 'Traz para a biblioteca todos os vídeos do CDN de vídeos (cdn-videos-eight.vercel.app).',
    input: S.obj(), call: () => ['POST', '/api/videos/import-cdn'] },
  { name: 'remover_video', title: 'Remover vídeo', annotations: DESTR,
    description: 'Remove um vídeo da biblioteca do console (anúncios já criados não mudam).',
    input: S.obj({ id: S.int('ID do vídeo') }, ['id']), call: (a) => ['DELETE', `/api/videos/${a.id}`] },

  /* ---------- Modelos ---------- */
  { name: 'listar_modelos', title: 'Modelos de campanha', annotations: RO,
    description: 'Lista os modelos (id, nome, tipo, config). Tipos (todos criados pelo Smart+ do TikTok): web (conversão no site, controle manual), web_smart (conversão no site, automático), catalog_manual (catálogo, controle manual), catalog_smart (catálogo, automático) — esses quatro usam os seus vídeos; catalog_ads e catalog_ads_smart (anúncio de catálogo: 1 anúncio por produto do catálogo do modelo, com o vídeo do produto da coluna video_link e ligado a ele; produto sem vídeo fica de fora; link do modelo opcional). Controle manual = orçamento por conjunto, público e posicionamentos do modelo, lance definido, 1 vídeo por anúncio, sem criativos automáticos.',
    input: S.obj(), call: () => ['GET', '/api/templates'] },
  { name: 'salvar_modelo', title: 'Criar ou editar modelo', annotations: WRITE,
    description: `Cria (sem id) ou substitui (com id) um modelo de campanha. Para editar, leia antes com listar_modelos e mande o config completo.\n${TEMPLATE_CONFIG_HELP}`,
    input: S.obj({ id: S.int('ID para editar (vazio = novo)'), name: S.str('nome do modelo'), kind: S.str('tipo: catalog_ads (controle manual: você define público, posicionamento e lance) ou catalog_ads_smart (Smart+ automático: o TikTok amplia o público e otimiza)', { enum: ['catalog_ads', 'catalog_ads_smart'] }), config: S.obj({}, [], 'veja a descrição') }, ['name', 'kind', 'config']),
    call: (a) => (a.id ? ['PUT', `/api/templates/${a.id}`, { name: a.name, kind: a.kind, config: a.config }] : ['POST', '/api/templates', { name: a.name, kind: a.kind, config: a.config }]) },
  { name: 'remover_modelo', title: 'Remover modelo', annotations: DESTR,
    description: 'Apaga um modelo de campanha (lotes já criados com ele não mudam).', input: S.obj({ id: S.int('ID do modelo') }, ['id']), call: (a) => ['DELETE', `/api/templates/${a.id}`] },

  /* ---------- Subida em massa ---------- */
  { name: 'prever_lote', title: 'Revisar subida em massa', annotations: RO,
    description: 'Monta o plano de uma subida em massa SEM criar nada: nomes das campanhas/conjuntos/anúncios, totais, orçamento diário somado por moeda, chamadas de API e avisos (conta inativa, nome repetido). Sempre rode antes de criar_lote e mostre o resumo ao usuário.',
    input: BATCH_INPUT, call: (a) => ['POST', '/api/batches/preview', a] },
  { name: 'conferir_contas', title: 'Conferir pixel e identidade das contas', annotations: RO,
    description: 'Antes de criar_lote: lista os pixels de cada conta (pixels[]), a sugestão pré-selecionada (pixel: escolha anterior, nome do modelo ou o primeiro) e a identidade usada. Mostre os pixels ao usuário e peça que ele escolha o de cada conta: a sugestão não é uma escolha.',
    input: S.obj({ template_id: S.int('ID do modelo'), advertiser_ids: S.arr(S.str('ID da conta'), 'contas do lote') }, ['template_id', 'advertiser_ids']), call: (a) => ['POST', '/api/batches/check', a] },
  { name: 'criar_lote', title: 'Subir campanhas em massa', annotations: WRITE,
    description: 'Cria o lote: o worker sobe campanhas, conjuntos e anúncios em todas as contas, TUDO PAUSADO (não gasta). Exige pixels com o pixel que o usuário escolheu para cada conta (veja conferir_contas). Confirme com o usuário depois de prever_lote. Acompanhe com ver_lote; ative com ativar_lote.',
    input: BATCH_INPUT, call: (a) => ['POST', '/api/batches', a] },
  { name: 'listar_lotes', title: 'Lotes', annotations: RO,
    description: 'Últimos 100 lotes com progresso (criados, com erro, na fila, em revisão) e situação.',
    input: S.obj(), call: () => ['GET', '/api/batches'] },
  { name: 'ver_lote', title: 'Detalhe do lote', annotations: RO,
    description: 'Um lote com cada campanha: etapa, IDs criados, erros e revisão dos anúncios (aprovado/reprovado com motivo).',
    input: S.obj({ id: S.int('ID do lote') }, ['id']), call: (a) => ['GET', `/api/batches/${a.id}`] },
  { name: 'ativar_lote', title: 'Ativar lote (começa a gastar)', annotations: DESTR,
    description: 'Liga campanhas, conjuntos e anúncios criados por um lote. COMEÇA A GASTAR: só faça com confirmação explícita do usuário. only_approved=true liga só anúncios já aprovados na revisão.',
    input: S.obj({ id: S.int('ID do lote'), only_approved: S.bool('só anúncios aprovados') }, ['id']), call: (a) => ['POST', `/api/batches/${a.id}/activate`, { onlyApproved: !!a.only_approved }] },
  { name: 'pausar_lote', title: 'Pausar lote (para de gastar)', annotations: WRITE,
    description: 'Pausa todas as campanhas criadas por um lote: param de entregar e de gastar na hora. Pode usar sempre que o usuário pedir para parar. Para voltar, ativar_lote (com confirmação).',
    input: S.obj({ id: S.int('ID do lote') }, ['id']), call: (a) => ['POST', `/api/batches/${a.id}/pause`] },
  { name: 'refazer_erros_lote', title: 'Tentar de novo os erros', annotations: WRITE,
    description: 'Volta para a fila as campanhas do lote que deram erro (retoma de onde parou, sem duplicar).',
    input: S.obj({ id: S.int('ID do lote') }, ['id']), call: (a) => ['POST', `/api/batches/${a.id}/retry`] },
  { name: 'cancelar_lote', title: 'Cancelar lote', annotations: DESTR,
    description: 'Cancela o que ainda não subiu do lote (o que já foi criado continua pausado no TikTok).',
    input: S.obj({ id: S.int('ID do lote') }, ['id']), call: (a) => ['POST', `/api/batches/${a.id}/cancel`] },
  { name: 'planilha_campanhas', title: 'Planilha das campanhas', annotations: RO,
    description: 'Gera a planilha (CSV com ;) com uma linha por anúncio: conta, campanha, orçamento, público, conjunto, anúncio, vídeo, texto, CTA e URL com UTMs. Com batch_id usa um lote existente (inclui IDs criados); sem batch_id, passe os mesmos campos de prever_lote. Serve para criar à mão no Gerenciador enquanto a API não está aprovada.',
    input: S.obj({ batch_id: S.int('ID do lote existente'), ...BATCH_INPUT.properties }),
    call: (a) => (a.batch_id ? ['GET', `/api/batches/${a.batch_id}/plan.csv`] : ['POST', '/api/batches/plan.csv', a]) },

  /* ---------- Gestão ---------- */
  { name: 'listar_conjuntos', title: 'Conjuntos no ar', annotations: RO,
    description: 'Conjuntos conhecidos pelo console com status (ENABLE/DISABLE), se foram pausados pela regra e o gasto de hoje.',
    input: S.obj({ advertiser_id: S.str('filtrar por conta'), campaign_id: S.str('filtrar por campanha') }), call: (a) => ['GET', `/api/adgroups${qs(a)}`] },
  { name: 'ligar_pausar', title: 'Ligar ou pausar', annotations: DESTR,
    description: 'Liga (ENABLE) ou pausa (DISABLE) campanhas, conjuntos ou anúncios de UMA conta. Ligar começa a gastar: confirme com o usuário. Usa a rota do Smart+ e, se o TikTok recusar, a rota antiga. smart=false tenta a rota antiga primeiro (objetos criados à mão no fluxo antigo).',
    input: S.obj({ advertiser_id: S.str('ID da conta'), level: S.str('nível', { enum: ['campaign', 'adgroup', 'ad'] }), ids: S.arr(S.str('ID'), 'IDs do TikTok'), status: S.str('ação', { enum: ['ENABLE', 'DISABLE'] }), smart: S.bool('objetos Smart+') }, ['advertiser_id', 'level', 'ids', 'status']),
    call: (a) => ['POST', '/api/status-update', a] },
  { name: 'ajustar_orcamento', title: 'Ajustar orçamento diário', annotations: DESTR,
    description: 'Muda o orçamento diário de UMA campanha (quando o orçamento é da campanha) ou de UM conjunto (quando é por conjunto), na moeda da conta. Aceita vírgula. Aumentar orçamento gasta mais: mostre o valor atual e o novo e confirme com o usuário antes. Se o TikTok recusar (ex.: orçamento está no outro nível ou abaixo do mínimo), o erro diz o motivo.',
    input: S.obj({ advertiser_id: S.str('ID da conta'), level: S.str('nível', { enum: ['campaign', 'adgroup'] }), id: S.str('ID da campanha ou do conjunto no TikTok'), budget: S.str('novo orçamento diário, ex.: "120" ou "75,50"') }, ['advertiser_id', 'level', 'id', 'budget']),
    call: (a) => ['POST', '/api/budget-update', a] },

  /* ---------- Catálogos ---------- */
  { name: 'campos_do_catalogo', title: 'Colunas do catálogo', annotations: RO,
    description: 'Colunas da planilha de catálogo do TikTok (obrigatórias e opcionais) com explicação. A importação também aceita nomes em português e outros nomes comuns (preco, imagem, url, marca...).',
    input: S.obj(), call: () => ['GET', '/api/catalogs/fields'] },
  { name: 'listar_catalogos', title: 'Catálogos', annotations: RO,
    description: 'Catálogos do console: local (só no console, vira planilha/feed) ou tiktok (ligado a um BC). Mostra produtos válidos/inválidos e o link de feed. sync=true com bc_id relê os catálogos do BC no TikTok.',
    input: S.obj({ bc_id: S.str('filtrar por BC'), sync: S.bool('reler do TikTok (precisa do app aprovado)') }), call: (a) => ['GET', `/api/catalogs${qs({ bc_id: a.bc_id, sync: a.sync ? 1 : '' })}`] },
  { name: 'criar_catalogo', title: 'Criar catálogo', annotations: WRITE,
    description: 'Cria um catálogo. Sem bc_id: catálogo local (funciona já, sem a API) com link de feed próprio. Com bc_id: cria direto no Business Center do TikTok (precisa do app aprovado).',
    input: S.obj({ name: S.str('nome'), currency: S.str('moeda (padrão BRL)'), region: S.str('país (padrão BR)'), bc_id: S.str('BC do TikTok (opcional)') }, ['name']),
    call: (a) => ['POST', '/api/catalogs', a] },
  { name: 'ver_catalogo', title: 'Detalhe do catálogo', annotations: RO,
    description: 'Um catálogo: contagem de produtos (válidos, inválidos, enviados), link de feed e conjuntos de produtos.',
    input: S.obj({ catalog_id: S.str('ID do catálogo') }, ['catalog_id']), call: (a) => ['GET', `/api/catalogs/${enc(a.catalog_id)}`] },
  { name: 'pixels_do_catalogo', title: 'Pixels do catálogo', annotations: RO,
    description: 'Pixels vinculados ao catálogo no TikTok (bound: os que os lotes deste catálogo usam, com em quantas contas cada um está liberado) e os pixels das contas do BC que ainda dá para vincular (options).',
    input: S.obj({ catalog_id: S.str('ID do catálogo') }, ['catalog_id']), call: (a) => ['GET', `/api/catalogs/${enc(a.catalog_id)}/pixels`] },
  { name: 'vincular_pixel_catalogo', title: 'Vincular pixel ao catálogo', annotations: WRITE,
    description: 'Vincula um pixel (pixel_code, de pixels_do_catalogo → options) ao catálogo no TikTok. Depois disso, todo lote deste catálogo usa esse pixel.',
    input: S.obj({ catalog_id: S.str('ID do catálogo'), pixel_code: S.str('código do pixel') }, ['catalog_id', 'pixel_code']), call: (a) => ['POST', `/api/catalogs/${enc(a.catalog_id)}/pixels`, { pixel_code: a.pixel_code }] },
  { name: 'editar_catalogo', title: 'Editar catálogo', annotations: WRITE,
    description: 'Muda nome, moeda, país, a categoria do Google padrão do catálogo (produtos sem categoria herdam essa; aceita número como 201, nome como "Relógios" ou o caminho em inglês; vazio remove) ou o feed da loja. Feed da loja: link CSV/XML/Google Planilhas que o Kardume relê sozinho a cada store_feed_every_min (15, 60, 360 ou 1440); atualiza os produtos pelo SKU, deixa fora de estoque quem saiu do feed e, se o catálogo está no TikTok, envia o que mudou na hora. Vazio desliga. Ao ligar, a 1ª leitura é feita na hora.',
    input: S.obj({ catalog_id: S.str('ID'), name: S.str('nome'), currency: S.str('moeda'), region: S.str('país'), google_category: S.str('categoria do Google padrão'), store_feed_url: S.str('link do feed da loja (vazio desliga)'), store_feed_every_min: S.int('a cada quantos minutos reler: 15, 60, 360 ou 1440') }, ['catalog_id']),
    call: (a) => ['PATCH', `/api/catalogs/${enc(a.catalog_id)}`, a] },
  { name: 'remover_catalogo', title: 'Remover catálogo do console', annotations: DESTR,
    description: 'Apaga o catálogo e seus produtos do console (no TikTok nada muda; o link de feed para de funcionar).',
    input: S.obj({ catalog_id: S.str('ID') }, ['catalog_id']), call: (a) => ['DELETE', `/api/catalogs/${enc(a.catalog_id)}`] },
  { name: 'importar_produtos', title: 'Subir produtos no catálogo', annotations: WRITE,
    description: `Importa produtos num catálogo e valida cada um. Mande UMA destas fontes:
- products: lista de objetos (colunas do TikTok ou nomes comuns em português: sku/codigo, titulo/nome, descricao, preco, preco_promocional, link/url, imagem, marca, disponibilidade...). Preço pode ser 199.9, "199,90" ou "R$ 1.299,90".
- text: conteúdo de um CSV/TSV (separador ; , ou tab) ou de um feed XML Google Shopping.
- url: link de uma planilha do Google (aberta para leitura ou publicada como CSV), de um CSV ou de um feed XML da loja (Shopify, Nuvemshop, Yampi, WooCommerce).
mode: upsert (padrão, atualiza pelo sku_id e acrescenta) ou replace (o catálogo fica só com o que veio).
Produtos com erro ficam guardados como inválidos (não entram na planilha nem no feed). Retorna o relatório: válidos, inválidos com o motivo por linha, colunas ignoradas, SKUs repetidos.
Para listas grandes, mande em partes de até ~2000 produtos com mode=upsert.`,
    input: S.obj({ catalog_id: S.str('ID do catálogo'), products: S.arr(S.obj({}, [], 'um produto'), 'produtos'), text: S.str('conteúdo CSV/TSV/XML'), url: S.str('link do arquivo'), mode: S.str('modo', { enum: ['upsert', 'replace'] }), send: S.bool('obsoleto: o TikTok relê o feed sozinho') }, ['catalog_id']),
    call: (a) => ['POST', `/api/catalogs/${enc(a.catalog_id)}/products`, { products: a.products, text: a.text, url: a.url, mode: a.mode, send: a.send }] },
  { name: 'listar_produtos', title: 'Produtos do catálogo', annotations: RO,
    description: 'Produtos com dados, erros e avisos da validação e a aprovação do TikTok (review_status e review_info: motivo, sugestão, imagem, se pode ir para anúncio) da última conferência. status: valid, invalid (para corrigir), unsent (válidos ainda não enviados ao TikTok). review: approved (disponível no TikTok: ligado e em estoque), rejected, processing, unavailable (desligado ou indisponível), not_found, not_sent. q busca por SKU ou título.',
    input: S.obj({ catalog_id: S.str('ID'), status: S.str('filtro', { enum: ['valid', 'invalid', 'unsent'] }), review: S.str('aprovação no TikTok', { enum: ['approved', 'rejected', 'processing', 'unavailable', 'not_found', 'not_sent'] }), q: S.str('busca'), limit: S.int('até 2000, padrão 200'), offset: S.int('pular') }, ['catalog_id']),
    call: (a) => ['GET', `/api/catalogs/${enc(a.catalog_id)}/products${qs({ status: a.status, review: a.review, q: a.q, limit: a.limit, offset: a.offset })}`] },
  { name: 'ver_aprovacao', title: 'Aprovação dos produtos no TikTok', annotations: { ...RO, openWorldHint: true },
    description: 'Confere agora no TikTok a aprovação de cada produto de um catálogo ligado ao BC: quantos aprovados, reprovados e em análise, quantos já podem ir para anúncio, e para cada problema o motivo e a sugestão do TikTok (inclui imagem recusada e erros do último envio). Guarda o resultado no console. A análise do TikTok leva de minutos a horas depois do envio.',
    input: S.obj({ catalog_id: S.str('ID do catálogo no TikTok') }, ['catalog_id']),
    call: (a) => ['POST', `/api/catalogs/${enc(a.catalog_id)}/review`, {}] },
  { name: 'editar_produto', title: 'Criar ou corrigir produto', annotations: WRITE,
    description: 'Cria ou corrige um produto pelo SKU: só os campos enviados mudam (ex.: { "image_link": "https://..." } para corrigir a imagem). Revalida e diz se ficou válido.',
    input: S.obj({ catalog_id: S.str('ID'), sku_id: S.str('SKU'), fields: S.obj({}, [], 'campos a mudar') }, ['catalog_id', 'sku_id', 'fields']),
    call: (a) => ['PUT', `/api/catalogs/${enc(a.catalog_id)}/products/${enc(a.sku_id)}`, a.fields] },
  { name: 'remover_produtos', title: 'Remover produtos', annotations: DESTR,
    description: 'Remove produtos do catálogo no console: por lista de SKUs, todos os inválidos (invalid=true) ou todos (all=true).',
    input: S.obj({ catalog_id: S.str('ID'), sku_ids: S.arr(S.str('SKU'), 'SKUs'), invalid: S.bool('todos os inválidos'), all: S.bool('todos') }, ['catalog_id']),
    call: (a) => ['POST', `/api/catalogs/${enc(a.catalog_id)}/products/delete`, a] },
  { name: 'planilha_catalogo', title: 'Planilha do catálogo (modelo TikTok)', annotations: RO,
    description: 'Gera o CSV no modelo do TikTok com os produtos válidos, para subir em Catalog Manager → Adicionar produtos → Planilha. Prefira o link de feed (link_do_feed) quando o catálogo muda com frequência.',
    input: S.obj({ catalog_id: S.str('ID'), include_invalid: S.bool('incluir inválidos') }, ['catalog_id']),
    call: (a) => ['GET', `/api/catalogs/${enc(a.catalog_id)}/export.csv${qs({ all: a.include_invalid ? 1 : '' })}`] },
  { name: 'link_do_feed', title: 'Link do feed do catálogo', annotations: WRITE,
    description: 'Link público do feed CSV do catálogo (só produtos válidos, sempre atualizado). No TikTok: Catalog Manager → Adicionar produtos → Feed de dados → cole o link e escolha atualização diária. novo=true troca o link (o antigo para de funcionar).',
    input: S.obj({ catalog_id: S.str('ID'), novo: S.bool('gerar um link novo') }, ['catalog_id']),
    call: (a) => (a.novo ? ['POST', `/api/catalogs/${enc(a.catalog_id)}/feed-token`] : ['GET', `/api/catalogs/${enc(a.catalog_id)}`]),
    pick: (d) => ({ catalog_id: d.catalog_id, name: d.name, feed_url: d.feed_url, valid_products: d.valid, invalid_products: d.invalid }) },
  { name: 'enviar_catalogo_tiktok', title: 'Ligar catálogo ao TikTok', annotations: WRITE,
    description: 'Liga o catálogo ao TikTok por feed: catálogo local precisa de bc_id (cria o catálogo no BC) ou tiktok_catalog_id (usa um que já existe; os produtos dele passam a ser os do feed). O TikTok relê o link de feed do Kardume de hora em hora; nada é enviado produto a produto. Catálogo antigo que ainda recebia pela API: passa para feed.',
    input: S.obj({ catalog_id: S.str('ID'), bc_id: S.str('BC'), tiktok_catalog_id: S.str('catálogo do TikTok já existente'), only: S.str('quais', { enum: ['unsent', 'all'] }) }, ['catalog_id']),
    call: (a) => ['POST', `/api/catalogs/${enc(a.catalog_id)}/push`, a] },
  { name: 'criar_feed_tiktok', title: 'Cadastrar o feed no TikTok', annotations: WRITE,
    description: 'Cadastra no catálogo do TikTok o link de feed do Kardume, relido de hora em hora (o catálogo lá fica igual ao feed). Catálogo novo já ganha o feed sozinho no 1º produto válido; use para catálogo antigo ou se o cadastro falhou.',
    input: S.obj({ catalog_id: S.str('ID') }, ['catalog_id']),
    call: (a) => ['POST', `/api/catalogs/${enc(a.catalog_id)}/feed`, a] },
  { name: 'frequencia_feed_tiktok', title: 'Frequência do feed no TikTok', annotations: WRITE,
    description: 'Muda com que frequência o TikTok relê o feed do catálogo: HOURLY (de hora em hora, padrão), DAILY (uma vez por dia na hora dada, 0–23, horário de Brasília) ou OFF (parado: apaga o feed no TikTok; os produtos lá ficam como na última leitura). Voltar de OFF cadastra o feed de novo.',
    input: S.obj({ catalog_id: S.str('ID'), every: S.str('frequência', { enum: ['HOURLY', 'DAILY', 'OFF'] }), hour: S.int('hora (DAILY), 0–23, Brasília') }, ['catalog_id', 'every']),
    call: (a) => ['PUT', `/api/catalogs/${enc(a.catalog_id)}/feed`, { every: a.every, hour: a.hour }] },
  { name: 'criar_conjunto_produtos', title: 'Criar conjunto de produtos', annotations: WRITE,
    description: 'Cria no TikTok um conjunto de produtos (product set) com os SKUs informados, para usar no modelo de catálogo. Precisa do catálogo ligado ao TikTok.',
    input: S.obj({ catalog_id: S.str('ID'), name: S.str('nome'), sku_ids: S.arr(S.str('SKU'), 'SKUs') }, ['catalog_id', 'name', 'sku_ids']),
    call: (a) => ['POST', `/api/catalogs/${enc(a.catalog_id)}/sets`, { name: a.name, sku_ids: a.sku_ids }] },

  /* ---------- Vendas e regras ---------- */
  { name: 'listar_vendas', title: 'Vendas recebidas', annotations: RO,
    description: 'Vendas recebidas pelos webhooks (até 300, mais novas primeiro), com a campanha/conjunto/anúncio atribuídos pelas UTMs, e um resumo do período com chargeback separado do reembolso. Venda de teste (is_test) nunca entra na receita nem no ROI. filter: unattributed (aprovadas sem atribuição), attributed, refunded (reembolsos e chargebacks), chargeback (só chargebacks) ou test (só vendas de teste). teste: exclude tira as vendas de teste da lista; only deixa só elas.',
    input: S.obj({ filter: S.str('filtro', { enum: ['unattributed', 'attributed', 'refunded', 'chargeback', 'test'] }), teste: S.str('vendas de teste na lista (padrão: aparecem, marcadas com is_test)', { enum: ['exclude', 'only'] }),
      from: S.str('data inicial AAAA-MM-DD (São Paulo)'), to: S.str('data final AAAA-MM-DD'), q: S.str('busca: ID da venda, campanha ou conjunto'), limit: S.int('máximo de vendas (1 a 500, padrão 300)') }),
    calls: (a) => [['GET', `/api/sales${qs({ filter: a.filter, test: a.teste, from: a.from, to: a.to, q: a.q, limit: a.limit })}`], ['GET', `/api/sales/summary${qs({ from: a.from, to: a.to, q: a.q })}`]],
    merge: ([vendas, s]) => ({
      resumo: {
        aprovadas: s.approved, receita: Number(s.approved_amount), atribuidas: s.attributed, sem_atribuicao: s.unattributed,
        reembolsos: s.refunded - s.chargeback, reembolsos_valor: Math.round((Number(s.refunded_amount) - Number(s.chargeback_amount)) * 100) / 100,
        chargebacks: s.chargeback, chargebacks_valor: Number(s.chargeback_amount), vendas_de_teste: s.test,
      },
      vendas: vendas.map((v) => ({ ...v, tipo: v.is_test ? 'teste' : v.status === 'chargeback' ? 'chargeback' : v.status === 'refunded' ? 'reembolso' : v.status === 'approved' ? 'aprovada' : v.status })),
    }) },
  { name: 'listar_gateways', title: 'Webhooks dos gateways', annotations: RO,
    description: 'Gateways cadastrados e o link de webhook de cada um (o link contém o segredo: não publique).',
    input: S.obj(), call: () => ['GET', '/api/gateways'] },
  { name: 'criar_gateway', title: 'Criar webhook de gateway', annotations: WRITE,
    description: 'Gera o link de webhook para um gateway de pagamento (hubpay, perfectpay...). cents=true se o valor chega em centavos.',
    input: S.obj({ name: S.str('nome do gateway'), currency: S.str('moeda (padrão BRL)'), cents: S.bool('valor em centavos') }, ['name']),
    call: (a) => ['POST', '/api/gateways', a] },
  { name: 'ver_regras', title: 'Regra automática', annotations: RO,
    description: 'Ajustes da regra de pausar/religar conjuntos, as decisões que ela tomaria agora e o histórico de ações.',
    input: S.obj(), call: () => ['GET', '/api/rules'] },
  { name: 'ajustar_regras', title: 'Mudar a regra automática', annotations: DESTR,
    description: 'Muda os ajustes da regra (mande só os campos a mudar; veja os nomes em ver_regras.settings). mode: notify (só avisa) ou act (pausa/religa de verdade).',
    input: S.obj({ settings: S.obj({}, [], 'campos da regra') }, ['settings']), call: (a) => ['PUT', '/api/rules', a.settings] },
];

export const PROMPTS = [
  { name: 'subir_catalogo', title: 'Subir um catálogo', description: 'Passo a passo para subir um catálogo (planilha, link ou lista) e deixá-lo pronto no TikTok.',
    arguments: [{ name: 'fonte', description: 'arquivo, link ou descrição dos produtos', required: false }],
    text: (a) => `Quero subir um catálogo no Kardume${a.fonte ? ` a partir de: ${a.fonte}` : ''}.
1. Chame status e listar_catalogos. Se não houver catálogo adequado, crie com criar_catalogo (sem bc_id enquanto a API do TikTok não estiver ligada).
2. Importe com importar_produtos (url para link, text para conteúdo de arquivo, products para lista; em partes de até 2000).
3. Mostre o relatório: válidos, inválidos e os motivos. Corrija o que der com editar_produto e pergunte o que faltar.
4. Entregue o link_do_feed e explique: TikTok Catalog Manager → Adicionar produtos → Feed de dados → colar o link → atualização diária. Se a API estiver ligada, ofereça enviar_catalogo_tiktok.` },
  { name: 'subir_campanhas', title: 'Subir campanhas em massa', description: 'Monta e sobe um lote de campanhas com revisão antes.',
    arguments: [{ name: 'pedido', description: 'ex.: 10 campanhas por conta nas 5 contas com os vídeos do produto X', required: false }],
    text: (a) => `Quero subir campanhas no TikTok pelo Console${a.pedido ? `: ${a.pedido}` : ''}.
1. Chame status, listar_contas, listar_modelos e listar_videos.
2. Escolha (ou crie com salvar_modelo) o modelo; confirme comigo orçamento, público, link e textos.
3. Rode prever_lote e me mostre: total de campanhas/anúncios, orçamento diário somado e avisos. Rode conferir_contas e me pergunte qual pixel usar em cada conta.
4. Só com meu ok, rode criar_lote com os pixels que eu escolhi (tudo nasce pausado) e acompanhe com ver_lote.
5. Ativar (ativar_lote) só quando eu pedir. Se a API não estiver ligada, gere planilha_campanhas para eu criar à mão.` },
  { name: 'relatorio_do_dia', title: 'Relatório do dia', description: 'Gasto, vendas, ROAS e o que a regra fez hoje.', arguments: [],
    text: () => 'Use painel (hoje, nível campanha), ver_regras e eventos para me dar o resumo do dia: gasto, vendas, ROAS, CPA, campanhas que mais gastaram sem vender, o que a regra pausou e erros relevantes. Sugira ações, mas não execute nada sem meu ok.' },
];
