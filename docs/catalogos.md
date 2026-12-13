# Catálogos

Os produtos ficam no console. Há três jeitos de levá-los ao TikTok. Os dois primeiros já funcionam hoje, sem o app do TikTok aprovado.

| Jeito | Precisa da API? | Atualiza sozinho? | Quando usar |
|---|---|---|---|
| **Link de feed** | Não | Sim, o TikTok relê todo dia | O padrão. Mude o produto no console e ele chega lá no dia seguinte. |
| **Planilha** | Não | Não | Subida avulsa: baixe o CSV e envie no Catalog Manager. |
| **API** | Sim, depois da aprovação | Na hora | Envia na hora só o que mudou e cria conjuntos de produtos. |

## Passo a passo (sem API)

1. Em **Catálogos → Novo catálogo**, escolha "Só no console" e defina nome e moeda.
2. Importe os produtos de uma destas fontes:
   - arquivo CSV ou TSV (separador `;`, `,` ou tab);
   - XML do Google Shopping;
   - link do Google Planilhas aberto para leitura;
   - feed da loja (Shopify, Nuvemshop, Yampi, WooCommerce).
3. Veja o relatório da importação. Produtos com erro ficam marcados com o motivo. Corrija clicando no produto, ou reimporte.
4. No TikTok Ads Manager:
   1. Abra **Ferramentas → Catálogos**.
   2. Crie um catálogo de **E-commerce** na mesma moeda.
   3. Vá em **Adicionar produtos → Feed de dados**.
   4. Cole o **link do feed**, escolha atualização **diária** e salve.
5. Espere a revisão do TikTok, que costuma levar algumas horas. Depois use o catálogo nas campanhas de catálogo.

Só produtos válidos entram no feed e na planilha. Assim o TikTok não recusa o arquivo inteiro.

## Colunas

As colunas seguem o modelo do TikTok, que é o mesmo do Google Merchant. Use o botão **Baixar planilha modelo** para pegar o arquivo de exemplo.

Obrigatórias:

| Coluna | Conteúdo |
|---|---|
| `sku_id` | código do produto |
| `title` | nome do produto |
| `description` | descrição; se faltar, o título é usado |
| `availability` | disponibilidade (`in stock`, `out of stock`, `preorder`) |
| `condition` | condição (`new`, `refurbished`, `used`) |
| `price` | preço cheio |
| `link` | página do produto |
| `image_link` | imagem principal |

Opcionais: `sale_price`, `additional_image_link`, `video_link`, `brand`, `item_group_id` (variações), `google_product_category`, `product_type`, `gtin`, `mpn`, `color`, `size`, `gender`, `age_group`, `material`, `pattern`, `shipping_weight` e `custom_label_0` a `custom_label_4`.

**Nomes em português** também são aceitos: código, nome, descrição, preço, preço promocional, url, imagem, imagens adicionais, marca, disponibilidade (em estoque / esgotado), condição (novo / usado), cor, tamanho, categoria, EAN.

**Preço** pode vir como `199,90`, `R$ 1.299,90`, `1299.9` ou `199.90 BRL`. Na saída, sempre sai como `199.90 BRL`.

## O que a validação confere

- **Erros** (o produto não entra): campo obrigatório vazio; link ou imagem que não é um endereço http(s); preço zero; preço promocional maior ou igual ao preço cheio; disponibilidade ou condição não reconhecida; texto acima do tamanho máximo.
- **Avisos** (o produto entra mesmo assim): sem marca, sem descrição, link sem https, título com mais de 150 caracteres, imagem em gif/webp, moeda diferente da do catálogo.
- **SKU repetido** no mesmo arquivo: fica a última linha, e o relatório avisa.

**CONFERIR no primeiro uso:** baixe o modelo oficial no Catalog Manager e compare os cabeçalhos com `FIELDS` em `src/services/products.js`. Se algum nome for diferente, ajuste só ali.

## Com a API (depois da aprovação)

- **Catálogo local:** use "Ligar ao TikTok e enviar". Ele cria o catálogo no BC (ou usa um que já existe), envia os produtos válidos e passa a usar o ID do TikTok. O link de feed continua o mesmo.
- **Envios seguintes:** só vão os produtos novos ou alterados.
- **Conjuntos de produtos:** marque os produtos e crie o conjunto, para usar no modelo de campanha de catálogo.
