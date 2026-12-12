# Pedido do app na TikTok API for Business

Onde: https://business-api.tiktok.com/portal → **My Apps → Create new app**. Entre com a conta TikTok for Business que é dona (ou admin) dos seus Business Centers.

Os campos ficam em inglês porque a análise é feita pela equipe global do TikTok. Copie e cole.

## Campos

**App name**
```
Media Buying Console
```

**Company / Advertiser**
```
Digital Mastery Hub LTDA
```

**Website** (quando tiver o domínio, troque por ele)
```
https://tiktok-ads-console.vercel.app/home
```

**Privacy policy URL**
```
https://tiktok-ads-console.vercel.app/privacy
```

**Advertiser redirect URL**
```
https://tiktok-ads-console.vercel.app/tiktok/business/callback
```

**App description**
```
Media Buying Console is the internal advertising management platform of Digital Mastery Hub LTDA (CNPJ 48.963.853/0001-55), a Brazilian digital products company. It is used only by our own team to manage the ad accounts that belong to our Business Centers. It is not offered to third parties.

What it does:
1. Campaign management: our team creates campaigns, ad groups and ads in bulk from saved templates (for example, the same offer in several of our ad accounts). Everything is created paused and reviewed by a person before going live.
2. Creative management: we upload our own video creatives once and reuse them across our ad accounts.
3. Catalog management: we maintain our product catalogs and product sets and run catalog ads, both manual and Smart+.
4. Reporting: we read spend, impressions, clicks and conversions per account, campaign, ad group and ad, and match them with our own sales data to calculate return on ad spend.
5. Automated rules: our team sets thresholds to pause or resume our own ad groups based on spend and return, with a full history of every action and a limit of actions per run.
6. Events API: we send purchase events from our own checkout, with customer email and phone hashed (SHA-256) before leaving our servers.

Security: administrator login, access tokens encrypted with AES-256-GCM, secrets only in environment variables, HTTPS everywhere, and access can be revoked at any time in TikTok Business Center. We respect the API rate limits with a global request limiter.
```

**Permissões (scopes) a marcar**
- Ad Account Management
- Ads Management
- Reporting
- Audience Management (opcional, se for usar públicos)
- Creative Management
- Pixel Management
- Catalog Management
- Business Center (ler BCs e ativos)
- Events API / Measurement

Marque só o que vai usar. Pedir permissão demais é um dos motivos mais comuns de recusa.

## Depois de aprovado

1. Copie o **App ID** e o **Secret** e cadastre-os **só** nas variáveis da Vercel (`TIKTOK_APP_ID`, `TIKTOK_APP_SECRET`). Nunca mande por chat nem coloque no código.
2. No painel (`/app`), vá em **Conexões → Conectar TikTok** e marque **todos** os BCs na tela do TikTok.

## Dicas para aprovar

- Website, política de privacidade e razão social precisam bater entre si. Com o domínio próprio e um e-mail nele (ex.: contato@seudominio), a chance de aprovação aumenta.
- Se pedirem vídeo de demonstração, grave a tela do painel: login, Conexões, Modelos, Subir em massa e Painel.
- Se recusarem, responda pelo próprio portal explicando que é uso interno (só contas da própria empresa) e reenvie.
