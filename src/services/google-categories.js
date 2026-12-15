// Categorias do Google (Google Product Taxonomy) mais usadas em loja de e-commerce.
// O TikTok aceita a categoria pelo número ou pelo caminho em inglês; enviamos o caminho, que é o
// formato do exemplo que o próprio TikTok mostra no aviso do envio. Lista completa:
// https://www.google.com/basepages/producttype/taxonomy-with-ids.en-US.txt
export const GOOGLE_CATEGORIES = [
  [166, 'Apparel & Accessories', 'Roupas e acessórios'],
  [1604, 'Apparel & Accessories > Clothing', 'Roupas'],
  [212, 'Apparel & Accessories > Clothing > Shirts & Tops', 'Camisetas e blusas'],
  [2271, 'Apparel & Accessories > Clothing > Dresses', 'Vestidos'],
  [5322, 'Apparel & Accessories > Clothing > Activewear', 'Roupa de academia'],
  [213, 'Apparel & Accessories > Clothing > Underwear & Socks', 'Roupa íntima e meias'],
  [187, 'Apparel & Accessories > Shoes', 'Calçados'],
  [167, 'Apparel & Accessories > Clothing Accessories', 'Acessórios de roupa'],
  [178, 'Apparel & Accessories > Clothing Accessories > Sunglasses', 'Óculos de sol'],
  [6551, 'Apparel & Accessories > Handbags, Wallets & Cases', 'Bolsas e carteiras'],
  [188, 'Apparel & Accessories > Jewelry', 'Joias e bijuterias'],
  [201, 'Apparel & Accessories > Jewelry > Watches', 'Relógios'],
  [469, 'Health & Beauty', 'Saúde e beleza'],
  [491, 'Health & Beauty > Health Care', 'Saúde'],
  [525, 'Health & Beauty > Health Care > Fitness & Nutrition > Vitamins & Supplements', 'Vitaminas e suplementos'],
  [2915, 'Health & Beauty > Personal Care', 'Cuidados pessoais'],
  [473, 'Health & Beauty > Personal Care > Cosmetics', 'Cosméticos e maquiagem'],
  [479, 'Health & Beauty > Personal Care > Cosmetics > Perfume & Cologne', 'Perfumes'],
  [567, 'Health & Beauty > Personal Care > Cosmetics > Skin Care', 'Cuidados com a pele'],
  [486, 'Health & Beauty > Personal Care > Hair Care', 'Cabelo'],
  [536, 'Home & Garden', 'Casa e jardim'],
  [638, 'Home & Garden > Kitchen & Dining', 'Cozinha'],
  [222, 'Electronics', 'Eletrônicos'],
  [267, 'Electronics > Communications > Telephony > Mobile Phones', 'Celulares'],
  [278, 'Electronics > Computers', 'Computadores'],
  [1239, 'Toys & Games', 'Brinquedos e jogos'],
  [988, 'Sporting Goods', 'Esporte'],
  [990, 'Sporting Goods > Exercise & Fitness', 'Academia e exercícios'],
  [1, 'Animals & Pet Supplies', 'Pets'],
  [537, 'Baby & Toddler', 'Bebês'],
  [5181, 'Luggage & Bags', 'Malas e mochilas'],
  [412, 'Food, Beverages & Tobacco', 'Alimentos e bebidas'],
  [784, 'Media > Books', 'Livros'],
  [8, 'Arts & Entertainment', 'Arte e entretenimento'],
  [922, 'Office Supplies', 'Escritório'],
  [632, 'Hardware', 'Ferramentas'],
  [888, 'Vehicles & Parts', 'Veículos e peças'],
  [111, 'Business & Industrial', 'Negócios e indústria'],
].map(([id, path, label]) => ({ id, path, label }));

const BY_ID = new Map(GOOGLE_CATEGORIES.map((c) => [String(c.id), c]));
const BY_LABEL = new Map(GOOGLE_CATEGORIES.map((c) => [c.label.toLowerCase(), c]));

// "201", "Relógios" ou "201 · Relógios" viram o caminho em inglês; texto livre passa como veio.
export function resolveCategory(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const id = s.match(/^(\d+)\b/)?.[1];
  const hit = (id && BY_ID.get(id)) || BY_LABEL.get(s.toLowerCase()) || BY_LABEL.get(s.replace(/^\d+\s*[·-]\s*/, '').toLowerCase());
  return hit ? hit.path : s;
}

// Produto sem categoria herda a categoria padrão do catálogo.
export function withCatalogDefaults(data, cat) {
  const own = resolveCategory(data.google_product_category);
  const google = own || resolveCategory(cat?.google_category);
  return google ? { ...data, google_product_category: google } : data;
}
