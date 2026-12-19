// Toda configuração vem de variáveis de ambiente. Segredos nunca ficam no código.
const env = (k, d = '') => (process.env[k] ?? d).trim();

export const config = {
  databaseUrl: env('DATABASE_URL'),
  publicUrl: env('PUBLIC_URL', 'http://localhost:3000').replace(/\/$/, ''),
  adminPassword: env('ADMIN_PASSWORD'),
  sessionSecret: env('SESSION_SECRET'),
  tokenKey: env('TOKEN_KEY'), // 32 bytes em base64 (AES-256-GCM)
  // Tipos de modelo oferecidos para criar (o Kardume sobe só anúncio de catálogo). 'all' = todos (testes)
  kindsOffered: env('KINDS_OFFERED', 'catalog_ads,catalog_ads_smart'),
  // minutos de espera depois de o catálogo ser criado ou de os produtos irem ao TikTok, antes de subir campanha para ele
  allowPrivateUrls: env('ALLOW_PRIVATE_URLS', '') === '1', // só nos testes: deixa buscar link em localhost
  catalogWaitMin: Math.max(0, Number(env('CATALOG_WAIT_MIN', '60')) || 0),
  mcpToken: env('MCP_TOKEN'), // chave do conector do Claude (URL /mcp/<token>); vazio = MCP desligado
  tiktok: {
    appId: env('TIKTOK_APP_ID'),
    appSecret: env('TIKTOK_APP_SECRET'),
    apiBase: env('TIKTOK_API_BASE', 'https://business-api.tiktok.com/open_api/v1.3').replace(/\/$/, ''),
    authUrl: env('TIKTOK_AUTH_URL', 'https://business-api.tiktok.com/portal/auth'),
    qps: Number(env('TIKTOK_QPS', '8')), // fique abaixo do aprovado (começa em 10)
  },
  // Meta (Facebook e Instagram): app com Facebook Login for Business; config_id = configuração do login (usuário do sistema)
  meta: {
    appId: env('META_APP_ID'),
    appSecret: env('META_APP_SECRET'),
    loginConfigId: env('META_LOGIN_CONFIG_ID'),
    version: env('META_GRAPH_VERSION', 'v25.0'),
    apiBase: env('META_API_BASE', 'https://graph.facebook.com').replace(/\/$/, ''),
    dialogBase: env('META_DIALOG_BASE', 'https://www.facebook.com').replace(/\/$/, ''),
  },
  cdn: { url: env('CDN_URL', 'https://cdn-videos-eight.vercel.app').replace(/\/$/, ''), password: env('CDN_PASSWORD') },
  // e-mail transacional (recuperar senha). Sem chave, o painel diz para falar com o suporte.
  mail: { resendKey: env('RESEND_API_KEY'), from: env('MAIL_FROM') },
  telegram: { token: env('TELEGRAM_BOT_TOKEN'), chatId: env('TELEGRAM_CHAT_ID'), apiBase: env('TELEGRAM_API_BASE', 'https://api.telegram.org').replace(/\/$/, '') },
  company: {
    name: env('COMPANY_NAME', '[Razão social]'),
    cnpj: env('COMPANY_CNPJ', '[CNPJ]'),
    email: env('CONTACT_EMAIL'),
    product: env('PRODUCT_NAME', 'Media Buying Console'),
    address: env('COMPANY_ADDRESS', ''),
  },
};

export const tiktokReady = () => !!(config.tiktok.appId && config.tiktok.appSecret);
export const metaReady = () => !!(config.meta.appId && config.meta.appSecret && config.meta.loginConfigId);
