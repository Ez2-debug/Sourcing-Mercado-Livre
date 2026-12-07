// Briefing de um produto: uma pagina para decidir, montada so com os dados da
// analise de item (nenhuma consulta nova). A margem usa premissas que o usuario
// ajusta (comissao e frete do Mercado Livre); o resto vem como a fonte deu.

const reais = (v) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—');
const inteiro = (v) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }) : '—');
const pct = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '—');
const NIVEL = { low: 'baixa', medium: 'média', high: 'alta' };

const semAcento = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Palavras genericas demais para ligar uma busca ao produto.
const GENERICAS = new Set(['bicicleta', 'bike', 'para', 'novo', 'nova', 'kit', 'unidade', 'unidades', 'original', 'premium']);
const palavras = (x) => semAcento(x).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !GENERICAS.has(w));
const dec = (v) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '?');
// Link sem os parametros de rastreio, para caber na pagina.
const linkLimpo = (u) => String(u || '').split('?')[0];

export const PREMISSAS_PADRAO = { comissao: 0.14, frete: 12 };

// Margem por unidade vendendo pelo preco escolhido, com o custo posto no Brasil.
export function margem(preco, custo, premissas) {
  if (typeof preco !== 'number' || typeof custo !== 'number' || preco <= 0) return undefined;
  const p = { ...PREMISSAS_PADRAO, ...(premissas || {}) };
  const lucro = preco - preco * p.comissao - p.frete - custo;
  return { lucro: Math.round(lucro * 100) / 100, margem: lucro / preco };
}

// Recomendacao por regra simples e explicada; nunca previsao de venda.
export function recomendar(r, m) {
  const cls = (r.item_classificacao || r.nicho_classificacao || {}).rotulo || '';
  const vende = /muito bem|bem$/.test(cls);
  const fraco = /fraco/.test(cls);
  const loteBaixo = typeof r.menor_custo_pedido_minimo === 'number' && r.menor_custo_pedido_minimo <= 100;
  const margemBoa = m && m.margem >= 0.25;
  const margemRuim = !m || m.margem < 0.1;
  if (vende && margemBoa) return { nivel: 'priorizar', texto: 'Priorizar: o produto vende acima da média da categoria e a margem estimada passa de 25%. Pedir cotação formal e amostra.' };
  if (vende && !margemRuim) return { nivel: 'avaliar', texto: 'Avaliar: há demanda, mas a margem estimada é apertada. Negociar custo ou buscar preço de venda maior antes de comprar.' };
  if (fraco && loteBaixo && !margemRuim) return { nivel: 'testar', texto: 'Testar com lote pequeno: a demanda ainda é baixa, mas o pedido mínimo é pequeno e a conta fecha. Validar com poucas unidades antes de investir.' };
  if (margemRuim) return { nivel: 'nao-priorizar', texto: 'Não priorizar: com as premissas atuais a margem fica abaixo de 10% (ou falta custo de fornecedor). Rever custo, preço ou desistir.' };
  return { nivel: 'aguardar', texto: 'Acompanhar: demanda abaixo da média da categoria. Rever a análise em algumas semanas para ver se o produto ganha tração.' };
}

export function montarBriefing(a, premissas, precoVenda) {
  const r = a.resumo || {};
  const p = a.partes || {};
  const item = a.item || {};
  const preco = typeof precoVenda === 'number' ? precoVenda : (typeof item.preco === 'number' ? item.preco : r.preco_ml_mediano);
  const m = margem(preco, r.menor_custo_china, premissas);
  const rec = recomendar(r, m);
  const prem = { ...PREMISSAS_PADRAO, ...(premissas || {}) };
  const cat = r.categoria;
  // Buscas que dividem palavra com o nome do produto primeiro; depois as demais.
  const doNome = new Set(palavras(item.titulo));
  const todas = ((p.buscas && p.buscas.itens) || []).map((b) => b.termo);
  const ligadas = todas.filter((x) => palavras(x).some((w) => doNome.has(w)));
  // Com 4 ou mais buscas ligadas ao nome, so elas; senao, completa com as da categoria.
  const buscas = ligadas.length >= 4 ? ligadas.slice(0, 8) : ligadas.concat(todas.filter((x) => !ligadas.includes(x))).slice(0, 6);
  const concorrentes = ((p.ml && p.ml.itens) || []).slice(0, 5);
  // Fornecedores: os do proprio produto (par com a referencia) primeiro, pelo menor custo.
  const refId = r.item_referencia && r.item_referencia.id;
  const fornecedores = ((p.china && p.china.itens) || []).slice()
    .sort((x, y) => ((y.ml_id === refId) - (x.ml_id === refId)) || ((x.preco || 0) - (y.preco || 0))).slice(0, 4);
  const riscos = [
    r.menor_custo_semelhanca !== undefined && r.menor_custo_semelhanca < 0.9 ? `Par do fornecedor com semelhança ${dec(r.menor_custo_semelhanca)}: conferir fotos e especificação antes de comprar.` : '',
    /fraco|pouco/.test((r.item_classificacao || {}).rotulo || '') ? 'Demanda abaixo da média da categoria no Mercado Livre.' : '',
    concorrentes.some((x) => x.internacional) || item.internacional ? 'Concorrência de vendedores internacionais (Compra Internacional), que vendem sem estoque no Brasil.' : '',
    concorrentes.some((x) => x.regulatorio && x.regulatorio.length) ? `Produto possivelmente regulado (${[...new Set(concorrentes.flatMap((x) => (x.regulatorio || []).map((g) => g.orgao)))].join(', ')}).` : '',
    'NCM e tributos a confirmar com o despachante.',
  ].filter(Boolean);

  const secoes = [
    { titulo: 'Produto', linhas: [item.titulo || 'Sem nome', item.categoria || (cat && cat.titulo) || '', item.link ? `Anúncio de referência: ${linkLimpo(item.link)}` : ''].filter(Boolean) },
    { titulo: 'Demanda no Brasil (Mercado Livre)', linhas: [
      `Este produto: ${inteiro(r.item_vendas_mes)} vendas/mês${r.item_referencia ? ` (produto do catálogo, ${r.item_referencia.vendedores || '?'} vendedores)` : ''} — ${(r.item_classificacao || {}).rotulo || 'sem classificação'}.`,
      cat ? `Categoria ${cat.titulo}: ${inteiro(cat.pedidos_mes)} pedidos em ${cat.mes}, média de ${inteiro(r.media_por_produto_categoria)} por produto que vendeu, tíquete ${reais(cat.ticket_medio)}.` : '',
      `Nicho (${r.parecidos_ml || 0} parecidos): ${inteiro(r.vendas_ml_somadas)} vendas/mês somadas — ${(r.nicho_classificacao || {}).rotulo || '—'}.`,
      r.parecidos_shopee ? `Shopee: ${r.parecidos_shopee} parecidos, ${inteiro(r.vendas_shopee_somadas)} vendas em 30 dias.` : '',
    ].filter(Boolean) },
    { titulo: 'Concorrência e preço', linhas: [
      cat ? `Concorrência ${NIVEL[cat.concorrencia] || '?'}, oportunidade ${NIVEL[cat.oportunidade] || '?'} (JoomPulse).` : '',
      `Preço dos parecidos: ${reais(r.preco_ml_min)} a ${reais(r.preco_ml_max)}, mediana ${reais(r.preco_ml_mediano)}.`,
      ...concorrentes.map((x) => `• ${x.titulo} — ${reais(x.preco)}, ${inteiro(x.vendas_mes)}/mês, ${x.vendedores || '?'} vendedor(es)`),
    ].filter(Boolean) },
    { titulo: 'Fornecimento (China)', linhas: [
      r.menor_custo_china !== undefined ? `Custo posto no Brasil: ${reais(r.menor_custo_china)} por unidade, pedido mínimo ${inteiro(r.menor_custo_pedido_minimo)} un. (semelhança ${dec(r.menor_custo_semelhanca)}).` : 'Sem fornecedor encontrado.',
      ...fornecedores.map((x) => `• ${reais(x.preco)} · mín. ${inteiro(x.pedido_minimo)} un. · semelhança ${dec(x.semelhanca)} · ${linkLimpo(x.link)}`),
    ] },
    { titulo: 'Conta por unidade', linhas: m ? [
      `Vendendo a ${reais(preco)}: comissão ${pct(prem.comissao)} (${reais(preco * prem.comissao)}) + frete ${reais(prem.frete)} + custo ${reais(r.menor_custo_china)}.`,
      `Lucro estimado ${reais(m.lucro)} por unidade — margem ${pct(m.margem)}.`,
      'Premissas ajustáveis; não inclui imposto sobre a venda, devoluções nem publicidade.',
    ] : ['Sem custo de fornecedor ou preço de venda para calcular.'] },
    { titulo: 'Palavras para o anúncio', linhas: buscas.length ? [buscas.join(' · ')] : ['Sem buscas da categoria.'] },
    { titulo: 'Riscos', linhas: riscos.map((x) => `• ${x}`) },
    { titulo: 'Recomendação', linhas: [rec.texto] },
  ];
  const texto = [`BRIEFING — ${item.titulo || 'Produto'}`, `Gerado em ${new Date().toLocaleDateString('pt-BR')} · vendas e faturamento são estimativas do JoomPulse`, '']
    .concat(secoes.flatMap((s) => [s.titulo.toUpperCase(), ...s.linhas, ''])).join('\n');
  return { secoes, texto, recomendacao: rec, margem: m, preco };
}
