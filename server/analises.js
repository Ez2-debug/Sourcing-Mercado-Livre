'use strict';

/*
 * Analise de um item: as pesquisas relacionadas a um produto que o usuario
 * aponta (link do Mercado Livre ou nome), feitas pelo Claude no JoomPulse.
 *
 * Cinco consultas por analise:
 *   ml      meli_search_products com as palavras do produto, por vendas
 *   shopee  shopee_search_products com as mesmas palavras
 *   china   joompro_find_matching_products com os produtos do ML achados
 *   buscas  meli_get_category_keywords da categoria do produto
 *   categoria  meli_get_categories da mesma categoria: a media de vendas por
 *          produto que serve de regua para "vendendo bem"
 *
 * Os numeros sao ESTIMATIVAS do JoomPulse. O resumo so junta o que veio:
 * faixa de preco, media de vendas e concorrencia dos parecidos.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { ToolError, cleanEnv } = require('./meli');
const { daShopee, doJoompro, doMercadoLivre, lerResposta } = require('./maisvendidos');

const PARTES = ['ml', 'shopee', 'china', 'buscas', 'categoria'];

// Classificacao das vendas contra a media da categoria (pedidos do mes divididos
// pelos produtos que venderam). E comparacao de estimativas, nao previsao.
const FAIXAS = [
  [2, 'muito bem', 'ok'],
  [1, 'bem', 'ok'],
  [0.25, 'pouco', 'alerta'],
  [0, 'fraco', 'erro'],
];
function classificar(vendas, media) {
  if (typeof vendas !== 'number' || !media) return undefined;
  const r = vendas / media;
  const [, rotulo, tom] = FAIXAS.find(([min]) => r >= min);
  return { rotulo: `vendendo ${rotulo}`, tom, razao: Math.round(r * 100) / 100 };
}

function pasta() {
  const base = cleanEnv(process.env.CONECTA_HUB_SAIDA);
  return path.join(base ? path.dirname(base) : path.join(os.homedir(), 'ConectaHubSourcing'), 'analises');
}

const validarId = (id) => {
  if (!/^[a-z0-9-]{3,60}$/.test(String(id || ''))) throw new ToolError('O id da analise deve ter de 3 a 60 letras minusculas, numeros ou hifens.');
  return id;
};

function ler(id) {
  try {
    return JSON.parse(fs.readFileSync(path.join(pasta(), `${validarId(id)}.json`), 'utf8'));
  } catch (err) {
    if (err instanceof ToolError) throw err;
    return null;
  }
}

function gravar(a) {
  fs.mkdirSync(pasta(), { recursive: true });
  fs.writeFileSync(path.join(pasta(), `${a.id}.json`), JSON.stringify(a), 'utf8');
  return a;
}

// Os dados do item que o usuario apontou: link, nome e as palavras da busca.
function definirItem(id, item) {
  const a = ler(id) || { id: validarId(id), criado_em: new Date().toISOString(), partes: {} };
  a.item = { ...(a.item || {}), ...item };
  a.atualizado_em = new Date().toISOString();
  return gravar(a);
}

// As consultas que o Claude faz para uma analise. "china" e "buscas" dependem
// do resultado de "ml" (ids dos produtos e categoria).
function consultasDaAnalise(termos) {
  const q = String(termos || '').trim();
  if (!q) throw new ToolError('Informe as palavras do produto, por exemplo "garrafa termica 1 litro".');
  return [
    { parte: 'ml', ferramenta: 'meli_search_products', argumentos: { country: 'BR', queries: [q], sort_by: 'sales1m', limit: 30, preset: 'full_info' } },
    { parte: 'shopee', ferramenta: 'shopee_search_products', argumentos: { country: 'BR', queries: [q], sort_by: 'itemSales1m', limit: 30, preset: 'full_info' } },
    { parte: 'china', ferramenta: 'joompro_find_matching_products', argumentos: { country: 'BR', products: '<ate 10 productId de "ml">', min_score: 0.85, preset: 'full_info' } },
    { parte: 'buscas', ferramenta: 'meli_get_category_keywords', argumentos: { country: 'BR', categories: ['<categoryLeafId do primeiro produto de "ml">'] } },
    { parte: 'categoria', ferramenta: 'meli_get_categories', argumentos: { country: 'BR', categories: ['<categoryLeafId do primeiro produto de "ml">'], preset: 'full_info' } },
  ];
}

function gravarParte(id, parte, resposta) {
  if (!PARTES.includes(parte)) throw new ToolError(`Parte deve ser uma de: ${PARTES.join(', ')}.`);
  const a = ler(id) || { id: validarId(id), criado_em: new Date().toISOString(), item: {}, partes: {} };
  const linhas = lerResposta(resposta);
  let itens;
  if (parte === 'ml') itens = linhas.map(doMercadoLivre).map((x, i) => ({ ...x, categoria_id: linhas[i].categoryLeafId }));
  else if (parte === 'shopee') itens = linhas.map(daShopee).filter((x) => (x.vendas_mes || 0) < 1000000);
  else if (parte === 'china') itens = linhas.map(doJoompro);
  else if (parte === 'categoria') {
    itens = linhas.map((l) => ({
      titulo: l.categoryName, mes: String(l.periodDate || '').slice(0, 7), pedidos_mes: Math.round(l.categoryOrders || 0),
      faturamento_mes: Math.round(l.categoryRevenue || 0), produtos_com_venda: l.categoryProductsWithSalesCount,
      ticket_medio: Math.round((l.categoryAvgTicket || 0) * 100) / 100, vendedores_com_venda: l.categorySellersWithSalesCount,
      concorrencia: l.competitionLevel, oportunidade: l.opportunityLevel, crescimento_mes: l.categoryOrdersGrowth,
    }));
  }
  else {
    itens = linhas.map((l) => ({ termo: l.keyword || l.query || l.term, grupo: l.keywordGroup || l.group, categoria: l.categoryName, anuncios: l.keywordListingsCount }))
      .filter((x) => x.termo);
  }
  a.partes[parte] = { consultado_em: new Date().toISOString(), itens: itens.filter((x) => x.titulo || x.termo) };
  a.atualizado_em = new Date().toISOString();
  gravar(a);
  return { id: a.id, parte, itens: a.partes[parte].itens.length };
}

const mediana = (v) => { const s = v.filter((x) => typeof x === 'number').sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : undefined; };

// Numeros-resumo, so com o que as consultas trouxeram.
function resumir(a) {
  const ml = (a.partes.ml && a.partes.ml.itens) || [];
  const sh = (a.partes.shopee && a.partes.shopee.itens) || [];
  const cn = (a.partes.china && a.partes.china.itens) || [];
  const precos = ml.map((x) => x.preco).filter((x) => typeof x === 'number');
  const cat = (a.partes.categoria && a.partes.categoria.itens[0]) || null;
  const media = cat && cat.produtos_com_venda ? cat.pedidos_mes / cat.produtos_com_venda : undefined;
  // O item apontado: pelo id de referencia (o mesmo produto no catalogo) ou o primeiro parecido.
  const ref = (a.item && a.item.referencia && ml.find((x) => x.id === a.item.referencia)) || null;
  // Custo do fornecedor do proprio produto (par com o produto de referencia), se houver;
  // senao, o menor custo entre os fornecedores achados.
  const doItem = ref ? cn.filter((x) => x.ml_id === ref.id && typeof x.preco === 'number') : [];
  const custo = (doItem.length ? doItem : cn.filter((x) => typeof x.preco === 'number')).sort((x, y) => x.preco - y.preco)[0];
  return {
    parecidos_ml: ml.length,
    preco_ml_min: precos.length ? Math.min(...precos) : undefined,
    preco_ml_mediano: mediana(precos),
    preco_ml_max: precos.length ? Math.max(...precos) : undefined,
    vendas_ml_somadas: ml.reduce((n, x) => n + (x.vendas_mes || 0), 0) || undefined,
    vendedores_mediana: mediana(ml.map((x) => x.vendedores)),
    parecidos_shopee: sh.length,
    vendas_shopee_somadas: sh.reduce((n, x) => n + (x.vendas_mes || 0), 0) || undefined,
    fornecedores_china: cn.length,
    menor_custo_china: custo ? custo.preco : undefined,
    menor_custo_semelhanca: custo ? custo.semelhanca : undefined,
    menor_custo_pedido_minimo: custo ? custo.pedido_minimo : undefined,
    menor_custo_e_do_item: doItem.length > 0,
    categoria: cat || undefined,
    media_por_produto_categoria: media === undefined ? undefined : Math.round(media * 10) / 10,
    item_vendas_mes: ref ? ref.vendas_mes : undefined,
    item_referencia: ref ? { id: ref.id, titulo: ref.titulo, vendedores: ref.vendedores, link: ref.link } : undefined,
    item_classificacao: ref ? classificar(ref.vendas_mes, media) : undefined,
    nicho_classificacao: classificar(ml.length ? ml.reduce((n, x) => n + (x.vendas_mes || 0), 0) / ml.length : undefined, media),
  };
}

function lerAnalises() {
  let nomes;
  try {
    nomes = fs.readdirSync(pasta()).filter((n) => /\.json$/.test(n));
  } catch (_) {
    return [];
  }
  return nomes.map((n) => { try { return JSON.parse(fs.readFileSync(path.join(pasta(), n), 'utf8')); } catch (_) { return null; } })
    .filter(Boolean)
    .map((a) => {
      const resumo = resumir(a);
      const media = resumo.media_por_produto_categoria;
      // Cada parecido do ML ganha a sua classificacao contra a categoria.
      const partes = a.partes.ml ? { ...a.partes, ml: { ...a.partes.ml, itens: a.partes.ml.itens.map((x) => ({ ...x, classificacao: classificar(x.vendas_mes, media) })) } } : a.partes;
      return { ...a, partes, resumo };
    })
    .sort((x, y) => String(y.atualizado_em).localeCompare(String(x.atualizado_em)));
}

module.exports = { PARTES, classificar, consultasDaAnalise, definirItem, gravarParte, lerAnalises, resumir };
