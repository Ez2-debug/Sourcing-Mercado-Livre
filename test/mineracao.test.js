'use strict';

// Testa a mineracao e o envio ao Accio contra uma API simulada em 127.0.0.1.
// Rodar com: npm test

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');

const CATEGORIAS = {
  MLB1: {
    id: 'MLB1', name: 'Casa, Móveis e Decoração', picture: 'https://http2.mlstatic.com/cat1.png',
    permalink: 'https://www.mercadolivre.com.br/c/casa', total_items_in_this_category: 900,
    path_from_root: [{ id: 'MLB1', name: 'Casa, Móveis e Decoração' }],
    children_categories: [
      { id: 'MLB11', name: 'Organização para Casa', total_items_in_this_category: 500 },
      { id: 'MLB12', name: 'Outros', total_items_in_this_category: 400 },
      { id: 'MLB13', name: 'Iluminação Residencial', total_items_in_this_category: 100 },
    ],
  },
  MLB11: {
    id: 'MLB11', name: 'Organização para Casa', total_items_in_this_category: 500,
    path_from_root: [{ id: 'MLB1', name: 'Casa, Móveis e Decoração' }, { id: 'MLB11', name: 'Organização para Casa' }],
    children_categories: [],
  },
  MLB13: {
    id: 'MLB13', name: 'Iluminação Residencial', total_items_in_this_category: 100,
    path_from_root: [{ id: 'MLB1', name: 'Casa, Móveis e Decoração' }, { id: 'MLB13', name: 'Iluminação Residencial' }],
    children_categories: [],
  },
};

const RANKINGS = {
  MLB1: [{ id: 'MLB100', position: 1, type: 'PRODUCT' }, { id: 'MLB200', position: 2, type: 'PRODUCT' }, { id: 'MLBU900', position: 3, type: 'USER_PRODUCT' }],
  MLB11: [{ id: 'MLB100', position: 4, type: 'PRODUCT' }, { id: 'MLB300', position: 1, type: 'PRODUCT' }],
  MLB13: [{ id: 'MLB400', position: 1, type: 'PRODUCT' }],
};

const TENDENCIAS = { MLB11: [{ keyword: 'organizador de gaveta', url: 'https://lista.mercadolivre.com.br/x' }] };

const produto = (id, name, marca) => ({
  id, name, status: 'active', permalink: '', domain_id: 'MLB-X', date_created: '2024-01-23T03:41:51Z', last_updated: '2026-05-20T14:26:55Z',
  pictures: [{ url: `http://http2.mlstatic.com/${id}-a.jpg` }, { url: `https://http2.mlstatic.com/${id}-b.jpg` }],
  attributes: marca ? [{ id: 'BRAND', name: 'Marca', value_name: marca }] : [],
  main_features: [{ text: 'Destaque' }],
});

const PRODUTOS = {
  MLB100: produto('MLB100', 'Organizador De Gaveta Colmeia 12 Nichos', 'Genérica'),
  MLB200: produto('MLB200', 'Garrafa Térmica Inox 1 Litro', 'Xiaomi'),
  MLB300: produto('MLB300', 'Vape Descartável Organizador', ''),
  MLB400: produto('MLB400', 'Lâmpada Led Bulbo 9w', 'Genérica'),
};

const ANUNCIOS = {
  MLB100: { paging: { total: 2 }, results: [
    { item_id: 'MLB5001', price: 39.9, currency_id: 'BRL', seller_id: 1, shipping: { logistic_type: 'fulfillment' } },
    { item_id: 'MLB5002', price: 29.9, currency_id: 'BRL', seller_id: 2, official_store_id: 7, shipping: { logistic_type: 'xd_drop_off' } },
  ] },
  MLB200: { paging: { total: 150 }, results: [{ item_id: 'MLB5003', price: 899, currency_id: 'BRL', seller_id: 3 }] },
  MLB300: { paging: { total: 1 }, results: [{ item_id: 'MLB5004', price: 50, currency_id: 'BRL', seller_id: 4 }] },
  MLB400: { paging: { total: 5 }, results: [{ item_id: 'MLB5005', price: 9.9, currency_id: 'BRL', seller_id: 5 }] },
};

function rota(url) {
  let m;
  if ((m = url.match(/^\/categories\/(\w+)$/))) return CATEGORIAS[m[1]];
  if ((m = url.match(/^\/highlights\/MLB\/category\/(\w+)$/))) return RANKINGS[m[1]] && { content: RANKINGS[m[1]] };
  if ((m = url.match(/^\/trends\/MLB\/(\w+)$/))) return TENDENCIAS[m[1]];
  if ((m = url.match(/^\/products\/(\w+)\/items$/))) return ANUNCIOS[m[1]];
  if ((m = url.match(/^\/products\/(\w+)$/))) return PRODUTOS[m[1]];
  return undefined;
}

const SUPABASE = { pedidos: [], semTabela: false };

let servidor;
let tmp;
let minerarCategoria;
let saida;

before(async () => {
  servidor = http.createServer((req, res) => {
    const responder = (status, corpo) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(corpo));
    };
    if (req.url.startsWith('/rest/v1/')) {
      let corpo = '';
      req.on('data', (d) => { corpo += d; });
      req.on('end', () => {
        const tabela = req.url.split('/')[3].split('?')[0];
        SUPABASE.pedidos.push({ tabela, url: req.url, chave: req.headers.apikey, prefer: req.headers.prefer, linhas: JSON.parse(corpo) });
        if (SUPABASE.semTabela) return responder(404, { code: 'PGRST205', message: 'Could not find the table in the schema cache' });
        return responder(201, {});
      });
      return undefined;
    }
    if (req.method === 'POST' && req.url === '/oauth/token') return responder(200, { access_token: 't', expires_in: 21600 });
    if (req.url.startsWith('/user-products/')) return responder(403, { message: 'forbidden' });
    const corpo = rota(req.url);
    return corpo ? responder(200, corpo) : responder(404, { message: 'not found' });
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'conecta-hub-'));
  fs.mkdirSync(path.join(tmp, 'accio'));
  // meli.js le o ambiente ao ser carregado; por isso os require vem depois.
  process.env.MELI_API_BASE = `http://127.0.0.1:${servidor.address().port}`;
  process.env.MELI_CLIENT_SECRET = 'segredo-de-teste';
  process.env.CONECTA_HUB_SAIDA = path.join(tmp, 'mineracoes');
  process.env.ACCIO_WORK_DIR = path.join(tmp, 'accio');
  ({ minerarCategoria } = require('../server/mineracao'));
  saida = require('../server/saida');
});

after(() => {
  servidor.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('agrupa os produtos pela categoria mais especifica, com nome e foto', async () => {
  const m = await minerarCategoria('MLB1', {});
  assert.deepEqual(m.categorias.map((c) => c.id), ['MLB1', 'MLB11', 'MLB13'], 'a subcategoria "Outros" fica de fora');

  const org = m.categorias.find((c) => c.id === 'MLB11');
  assert.equal(org.caminho, 'Casa, Móveis e Decoração > Organização para Casa');
  assert.deepEqual(org.produtos.map((p) => p.id).sort(), ['MLB100', 'MLB300']);
  assert.equal(org.foto_e_de_produto, true, 'sem imagem propria, a capa vem de um produto');
  assert.equal(m.categorias[0].foto, 'https://http2.mlstatic.com/cat1.png');

  const gaveta = org.produtos.find((p) => p.id === 'MLB100');
  assert.equal(gaveta.melhor_posicao, 1);
  assert.equal(gaveta.aparicoes.length, 2);
  assert.equal(gaveta.foto, 'https://http2.mlstatic.com/MLB100-a.jpg', 'foto sempre em https');
  assert.equal(gaveta.anuncios.menor_preco.valor, 29.9);
  assert.equal(gaveta.anuncios.vendedores, 2);
  assert.equal(gaveta.anuncios.no_full, 1);
  assert.deepEqual(gaveta.tendencias_relacionadas, ['organizador de gaveta']);
  assert.equal(gaveta.sinais.sem_marca, true);
});

test('sinaliza marca, regulacao e produto proibido', async () => {
  const m = await minerarCategoria('MLB1', {});
  const todos = m.categorias.flatMap((c) => c.produtos);
  const por = (id) => todos.find((p) => p.id === id);

  assert.equal(por('MLB200').sinais.sem_marca, false);
  assert.deepEqual(por('MLB400').sinais.regulatorio.map((r) => r.orgao), ['Inmetro']);
  assert.equal(por('MLB300').prioridade.pontos, 0, 'proibido zera a prioridade');
  assert.equal(por('MLBU900').detalhe_indisponivel, 'HTTP 403');
  assert.equal(m.resumo.produtos_sem_detalhe, 1);
});

test('termo em alta so bate com palavras inteiras, incluindo numeros', () => {
  const { termosRelacionados, sinaisRegulatorios } = require('../server/mineracao');
  const nome = 'Power Bank 20000mAh Para iPhone e Samsung';
  assert.deepEqual(termosRelacionados(nome, ['iphone 11', 'power bank', 'radio px']), ['power bank']);
  assert.deepEqual(sinaisRegulatorios('Kit Chave Precisão 115 Peças'), [], 'o nome da categoria nao entra no alerta');
});

test('profundidade 0 minera so a categoria informada', async () => {
  const m = await minerarCategoria('MLB1', { profundidade: 0 });
  assert.deepEqual(m.categorias.map((c) => c.id), ['MLB1']);
  assert.equal(m.categorias[0].produtos.length, 3);
});

test('recusa parametros fora do limite', async () => {
  await assert.rejects(() => minerarCategoria('MLB1', { profundidade: 9 }), /profundidade invalido/);
});

test('grava o catalogo e envia ao Accio so o que passa nos filtros', async () => {
  const m = await minerarCategoria('MLB1', {});
  const arq = saida.salvarMineracao(m);
  const html = fs.readFileSync(arq.catalogo, 'utf8');
  assert.match(html, /Casa, Móveis e Decoração &gt; Organização para Casa/);
  assert.match(html, /<img[^>]+MLB100-a\.jpg/);

  const envio = saida.enviarParaAccio(saida.carregarMineracao(), {});
  assert.equal(envio.produtos_enviados, 1);
  assert.deepEqual(envio.descartados, { proibido: 1, regulado: 1, marca_registrada: 1, sem_detalhe: 1 });
  const pacote = JSON.parse(fs.readFileSync(path.join(envio.pasta, 'produtos.json'), 'utf8'));
  assert.deepEqual(pacote.produtos.map((p) => p.id), ['MLB100']);
  const briefing = fs.readFileSync(path.join(envio.pasta, 'briefing-sourcing.md'), 'utf8');
  assert.match(briefing, /!\[Organizador De Gaveta Colmeia 12 Nichos\]\(https:\/\/http2\.mlstatic\.com\/MLB100-a\.jpg\)/);

  const amplo = saida.enviarParaAccio(saida.carregarMineracao(arq.id), { incluir_marcas: true, incluir_regulados: true });
  assert.equal(amplo.produtos_enviados, 3, 'o proibido nunca segue');
  assert.throws(() => saida.carregarMineracao('../fora'), /nao encontrado/);
});

test('painel traz indicadores, sugestoes e a variacao entre mineracoes', async () => {
  const primeira = await minerarCategoria('MLB1', {});
  primeira.consultado_em = '2026-01-01T10:00:00.000Z';
  saida.salvarMineracao(primeira);

  // Na segunda leitura o organizador cai de 1º para 2º no ranking da raiz.
  RANKINGS.MLB1[0].position = 2;
  RANKINGS.MLB1[1].position = 1;
  const segunda = await minerarCategoria('MLB1', {});
  segunda.consultado_em = '2026-01-08T10:00:00.000Z';
  const arq = saida.salvarMineracao(segunda);
  const ind = arq.indicadores;

  assert.deepEqual(ind.triagem, { apto: 1, marca_registrada: 1, regulado: 1, proibido: 1, sem_detalhe: 1 });
  assert.equal(ind.totais.aptos_para_cotacao, 1);
  assert.equal(ind.vendas.registros_com_campo_de_venda.length, 0);
  assert.match(ind.vendas.observacao, /nao devolveu nenhum campo de vendas/);

  assert.equal(ind.sugestoes[0].id, 'MLB100', 'o apto vem primeiro');
  assert.ok(ind.sugestoes[0].motivos.includes('sem marca registrada'));
  assert.ok(!ind.sugestoes.some((s) => s.id === 'MLB300'), 'proibido nunca e sugerido');
  assert.match(ind.sugestoes.find((s) => s.id === 'MLB200').ressalvas[0], /marca registrada \(Xiaomi\)/);

  assert.deepEqual(ind.variacao.subiram.map((x) => x.id), ['MLB200']);
  assert.deepEqual(ind.variacao.desceram.map((x) => [x.id, x.posicao_anterior, x.posicao]), [['MLB100', 1, 2]]);

  const html = fs.readFileSync(arq.painel, 'utf8');
  assert.match(html, /Triagem para cotação/);
  assert.match(html, /1º → 2º/);
  assert.equal(saida.gerarPainel(saida.carregarMineracao(arq.id)).indicadores.variacao.mineracao_anterior, '20260101-100000-MLB1');
});

test('so marca conhecida barra; marca de vendedor segue com aviso', () => {
  const { classificarMarca } = require('../server/marcas');
  const { situacao, sugerir } = require('../server/indicadores');
  const { sinaisRegulatorios } = require('../server/mineracao');
  assert.equal(classificarMarca('Tramontina'), 'conhecida');
  assert.equal(classificarMarca('Philips Walita'), 'conhecida');
  assert.equal(classificarMarca('Marqs Home'), 'de_vendedor');
  assert.equal(classificarMarca('Genérica'), 'sem_marca');

  const produto = (marca_conhecida) => ({
    id: 'MLB1', nome: 'Mangueira De Jardim 50m', marca: 'Marqs Home', categoria: 'Jardim', melhor_posicao: 1,
    aparicoes: [{}], tendencias_relacionadas: [], sinais: { sem_marca: false, marca_conhecida, regulatorio: [] },
    prioridade: { pontos: 50, componentes: {} },
  });
  assert.equal(situacao(produto(false)), 'apto');
  assert.equal(situacao(produto(true)), 'marca_registrada');
  const antiga = produto(false);
  delete antiga.sinais.marca_conhecida;
  assert.equal(situacao(antiga), 'marca_registrada', 'mineracao antiga continua barrando qualquer marca');
  const [s] = sugerir({ categorias: [{ produtos: [produto(false)] }] }, 1);
  assert.equal(s.apto, true);
  assert.match(s.ressalvas[0], /marca do vendedor \(Marqs Home\)/);

  const orgaos = (n) => sinaisRegulatorios(n).map((r) => r.orgao);
  assert.deepEqual(orgaos('Ducha Eletrônica 7500W'), ['Inmetro']);
  assert.deepEqual(orgaos('Percarbonato De Sódio 1kg'), ['Anvisa']);
  assert.deepEqual(orgaos('Kit 10 Potes De Vidro Hermético Marmita Forno Micro-ondas Airfryer'), [], 'uso citado no fim do nome nao conta');
  assert.deepEqual(orgaos('Capa Protetora Colchão Box Casal'), [], 'acessorio nao herda a exigencia');
  assert.deepEqual(orgaos('Suporte De Celular Veicular Bluetooth'), ['Anatel']);
});

test('sugere NCM pela tabela oficial e so da codigo quando ha palavra em comum', async () => {
  process.env.NCM_TABELA = path.join(__dirname, 'fixtures', 'ncm-recorte.json');
  const { anotarNcm, carregarTabela, sugerirNcm } = require('../server/ncm');
  const t = await carregarTabela();

  const rodizio = sugerirNcm(t, 'Kit 8 Rodinhas Para Moveis Rodízio Roda 50mm', '');
  assert.deepEqual(rodizio.posicao.map((p) => p.codigo), ['83.02', '83.01']);
  assert.ok(rodizio.sugestoes.some((s) => s.codigo === '8302.20.00'), 'rodizios');

  const cortina = sugerirNcm(t, 'Cortina Blackout 4,00x2,80 Metros', '');
  assert.equal(cortina.posicao[0].codigo, '63.03');
  assert.deepEqual(cortina.sugestoes, [], 'sem palavra em comum fica so a posicao');

  assert.deepEqual(sugerirNcm(t, 'Power Bank 20000mAh', '').sugestoes.map((s) => s.codigo), ['8507.60.00'], 'unico codigo na subposicao');
  assert.equal(sugerirNcm(t, 'Suporte De Celular Veicular', ''), null, 'tipo fora do dicionario');

  const produtos = [{ id: 'A', nome: 'Kit 10 Pote De Vidro Hermético', atributos: [{ nome: 'Material', valor: 'Vidro' }] }, { id: 'B' }];
  const resumo = await anotarNcm(produtos);
  assert.equal(resumo.disponivel, true);
  assert.equal(resumo.produtos_com_sugestao, 1);
  assert.equal(produtos[0].ncm.posicao[0].codigo, '70.13');
});

test('registra estimativas de terceiros e mostra no painel com a fonte', async () => {
  const { registrarEstimativas } = require('../server/estimativas');
  const m = await minerarCategoria('MLB1', {});
  m.consultado_em = '2026-02-01T10:00:00.000Z';
  const arq = saida.salvarMineracao(m);
  assert.equal(arq.indicadores.estimativas_externas, null);

  const gravada = saida.carregarMineracao(arq.id);
  const registro = registrarEstimativas(gravada, {
    fonte: 'JoomPulse',
    estimativas: [{ produto_id: 'mlb100', vendas: 320, faturamento: 9568, crescimento_percentual: 18.5, tendencia: 'subindo' }, { produto_id: 'MLB999', vendas: 5 }],
  });
  assert.deepEqual([registro.registrados, registro.fora_da_mineracao], [1, ['MLB999']]);
  const { painel, indicadores } = saida.regravarMineracao(gravada);

  assert.deepEqual(indicadores.estimativas_externas.fontes, ['JoomPulse']);
  assert.equal(indicadores.estimativas_externas.ranking_por_vendas[0].valor, 320);
  assert.ok(indicadores.sugestoes[0].motivos.some((x) => /estimativa da JoomPulse: 320 un\. · R\$ 9\.568 por semana, tendência subindo \(\+18,5%\)/.test(x)));
  assert.match(fs.readFileSync(painel, 'utf8'), /Estimativas de JoomPulse, não transações reais/);
  assert.equal(saida.carregarMineracao(arq.id).categorias.flatMap((c) => c.produtos).find((p) => p.id === 'MLB100').estimativa_externa.vendas, 320);

  assert.throws(() => registrarEstimativas(gravada, { fonte: '', estimativas: [{ produto_id: 'MLB100', vendas: 1 }] }), /Informe a fonte/);
  assert.throws(() => registrarEstimativas(gravada, { fonte: 'X', estimativas: [{ produto_id: 'MLB100', vendas: -1 }] }), /vendas invalido/);
  assert.throws(() => registrarEstimativas(gravada, { fonte: 'X', estimativas: [{ produto_id: 'MLB999', vendas: 1 }] }), /Nenhum produto_id/);
});

test('grava a mineracao no Supabase e so envia a chave ao proprio Supabase', async () => {
  const supabase = require('../server/supabase');
  const m = await minerarCategoria('MLB1', {});
  m.consultado_em = '2026-03-01T10:00:00.000Z';
  saida.salvarMineracao(m);

  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_KEY;
  assert.equal(await supabase.salvarSeConfigurado(m), undefined, 'sem configuracao nada e enviado');
  await assert.rejects(() => supabase.salvarNoSupabase(m), /nao esta configurado/);

  process.env.SUPABASE_KEY = 'chave-de-teste';
  process.env.SUPABASE_URL = 'https://exemplo.com';
  await assert.rejects(() => supabase.salvarNoSupabase(m), /Endereco do Supabase invalido/);
  assert.equal(SUPABASE.pedidos.length, 0);

  process.env.SUPABASE_URL = process.env.MELI_API_BASE;
  const r = await supabase.salvarNoSupabase(m);
  assert.deepEqual([r.categorias, r.produtos], [3, 5]);
  assert.deepEqual(SUPABASE.pedidos.map((p) => p.tabela), ['chs_mineracoes', 'chs_categorias', 'chs_produtos']);
  assert.ok(SUPABASE.pedidos.every((p) => p.chave === 'chave-de-teste' && /merge-duplicates/.test(p.prefer)));
  assert.match(SUPABASE.pedidos[2].url, /on_conflict=mineracao_id,produto_id/);
  const gaveta = SUPABASE.pedidos[2].linhas.find((l) => l.produto_id === 'MLB100');
  assert.deepEqual([gaveta.situacao, gaveta.tipo_de_marca, gaveta.menor_preco, gaveta.mineracao_id], ['apto', 'sem_marca', 29.9, m.id]);
  assert.equal(SUPABASE.pedidos[2].linhas.find((l) => l.produto_id === 'MLBU900').situacao, 'sem_detalhe');

  SUPABASE.semTabela = true;
  assert.match((await supabase.salvarSeConfigurado(m)).erro, /Rode supabase\/schema\.sql/);
  SUPABASE.semTabela = false;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_KEY;
});

// Le as entradas de um ZIP pelo diretorio central, para conferir o .xlsx gerado.
function lerZip(buf) {
  const zlib = require('node:zlib');
  const fim = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let pos = buf.readUInt32LE(fim + 16);
  const entradas = {};
  for (let i = 0; i < buf.readUInt16LE(fim + 10); i += 1) {
    const metodo = buf.readUInt16LE(pos + 10);
    const tamanho = buf.readUInt32LE(pos + 20);
    const nomeLen = buf.readUInt16LE(pos + 28);
    const local = buf.readUInt32LE(pos + 42);
    const nome = buf.toString('utf8', pos + 46, pos + 46 + nomeLen);
    const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const corpo = buf.subarray(inicio, inicio + tamanho);
    entradas[nome] = metodo === 8 ? zlib.inflateRawSync(corpo) : corpo;
    pos += 46 + nomeLen;
  }
  return entradas;
}

test('exporta a planilha Excel com foto, links e a aba de explicacao', async () => {
  const { montarPlanilha } = require('../server/planilha');
  const { crc32, medirImagem } = require('../server/xlsx');
  assert.equal(crc32(Buffer.from('123456789')), 0xCBF43926);

  // JPEG minimo: so o cabecalho com as dimensoes (120 x 60).
  const jpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xC0, 0x00, 0x11, 0x08, 0x00, 0x3C, 0x00, 0x78, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xFF, 0xD9]);
  assert.deepEqual(medirImagem(jpeg), { tipo: 'jpeg', altura: 60, largura: 120 });

  const m = await minerarCategoria('MLB1', {});
  m.id = '20260401-100000-MLB1';
  const pedidas = [];
  const r = await montarPlanilha([m], async (u) => { pedidas.push(u); return u.includes('MLB200') ? null : jpeg; });
  assert.deepEqual([r.produtos, r.com_foto, r.sem_detalhe], [4, 3, 1]);
  assert.equal(pedidas.length, 4);

  const zip = lerZip(r.buffer);
  assert.equal(Object.keys(zip)[0], '[Content_Types].xml');
  assert.equal(Object.keys(zip).filter((n) => n.startsWith('xl/media/')).length, 3);
  const folha = zip['xl/worksheets/sheet1.xml'].toString('utf8');
  assert.match(folha, /Organizador De Gaveta Colmeia 12 Nichos/);
  assert.match(folha, /Casa, Móveis e Decoração &gt; Organização para Casa/);
  assert.match(folha, /foto indisponível/);
  assert.match(folha, /<autoFilter ref="A1:AA5"\/>/);
  // 23/01/2024 como numero de serie do Excel, na coluna "No catalogo desde"
  assert.match(folha, /<c r="N2" s="13"><v>45314<\/v><\/c>/);
  assert.match(folha, /<pane xSplit="2" ySplit="1" topLeftCell="C2"/);
  assert.match(zip['xl/worksheets/_rels/sheet1.xml.rels'].toString('utf8'), /Target="https:\/\/www\.mercadolivre\.com\.br\/p\/MLB100" TargetMode="External"/);
  // a foto 120x60 cabe em 96 px mantendo a proporcao
  assert.match(zip['xl/drawings/drawing1.xml'].toString('utf8'), /<xdr:ext cx="914400" cy="457200"\/>/);
  assert.match(zip['xl/worksheets/sheet2.xml'].toString('utf8'), /Não é estimativa de vendas/);

  saida.salvarMineracao(Object.assign(m, { consultado_em: '2026-04-01T10:00:00.000Z' }));
  assert.deepEqual(saida.mineracoesDoDia(saida.dataLocal('2026-04-01T10:00:00.000Z')).map((x) => x.id), ['20260401-100000-MLB1']);
});

test('a fila confere as categorias e roda em rodizio pela mais antiga', async () => {
  const fila = require('../server/fila');
  assert.deepEqual(fila.lerFila().categorias, []);

  const r = await fila.definirFila({
    categorias: [{ categoria_id: 'mlb11', origem: 'CNAE 4759-8/99' }, { categoria_id: 'MLB13' }, { categoria_id: 'MLB11' }, { categoria_id: 'MLB77777' }],
    enviar_para_accio: true,
  });
  assert.equal(r.total, 2, 'repetida some e inexistente fica de fora');
  assert.deepEqual(r.categorias_inexistentes, ['MLB77777']);
  assert.deepEqual(r.categorias[0], { id: 'MLB11', nome: 'Organização para Casa', caminho: 'Casa, Móveis e Decoração > Organização para Casa', origem: 'CNAE 4759-8/99' });
  assert.equal(fila.lerFila().enviar_para_accio, true);

  const f = fila.lerFila();
  const ordem = (ids) => fila.ordenarFila(f, ids).map((c) => c.id);
  assert.deepEqual(ordem([]), ['MLB11', 'MLB13'], 'nunca mineradas seguem a ordem da fila');
  assert.deepEqual(ordem(['20260102-100000-MLB11']), ['MLB13', 'MLB11'], 'a nunca minerada vem primeiro');
  assert.deepEqual(ordem(['20260103-100000-MLB13', '20260102-100000-MLB11']), ['MLB11', 'MLB13'], 'depois, a mais antiga');
  assert.deepEqual(ordem(['20260104-100000-MLB11', '20260103-100000-MLB13', '20260102-100000-MLB11']), ['MLB13', 'MLB11']);

  await assert.rejects(() => fila.definirFila({ categorias: [] }), /ao menos uma categoria/);
  await assert.rejects(() => fila.definirFila({ categorias: [{ categoria_id: 'MLB77777' }] }), /Nenhuma das categorias existe/);
});

test('le o sourcing.md do Accio e cruza candidatos com produtos', () => {
  const { cruzar, lerSourcingMd } = require('../server/sourcing');
  const md = [
    '| # | Image | Product/Supplier | Supplier | Price / MOQ | Location | Match | Recommendation reason |',
    '|---|---|---|---|---|---|---|---|',
    '| 1 | ![](https://s.alicdn.com/a.jpg) | [Mattress Cover Waterproof Quilted](https://www.alibaba.com/product-detail/x_1.html) | Yiwu Qibei Co., Ltd. | $2.10-7.32 / 2 pieces | Zhejiang, CN | 88/100 | Equivalente ao protetor de colchão impermeável matelado. |',
    '| 2 | ![](https://s.alicdn.com/b.jpg) | [Rodízios Giratórios para Móveis](https://www.alibaba.com/product-detail/x_2.html) | Jiangmen Baolan Co., Ltd. | $3 / 8 Pieces | Guangdong, CN | 84/100 | Kit com 8 rodízios e freio. |',
    '| 3 | ![](https://s.alicdn.com/c.jpg) | [LED Fairy Light](https://www.alibaba.com/product-detail/x_3.html) | Shenzhen My Fashion Ltd. | $0.32 / 2000 Pieces | Guangdong, CN | 84/100 | Atende ao produto MLB53507162. |',
  ].join('\n');
  const candidatos = lerSourcingMd(md);
  assert.equal(candidatos.length, 3);
  assert.deepEqual([candidatos[0].preco, candidatos[0].moq, candidatos[0].fornecedor], ['$2.10-7.32', '2 pieces', 'Yiwu Qibei Co., Ltd.']);
  assert.equal(candidatos[1].link, 'https://www.alibaba.com/product-detail/x_2.html');

  const produtos = [
    { id: 'MLB53507162', nome: 'Kit 10 Fio Fada Cordão Luz' },
    { id: 'MLB47426343', nome: 'Capa Protetora Colchão Box Casal Matelado Impermeável' },
    { id: 'MLB67076748', nome: 'Kit 8 Rodinhas Para Moveis Rodízio Giratória' },
    { id: 'MLB999', nome: 'Cadeira Escritório Ergonômica' },
  ];
  const { par, sobraram } = cruzar(produtos, candidatos);
  assert.deepEqual([par.get('MLB53507162').candidato.numero, par.get('MLB53507162').exato], [3, true], 'pelo codigo');
  assert.deepEqual([par.get('MLB47426343').candidato.numero, par.get('MLB47426343').exato], [1, false], 'por semelhanca');
  assert.equal(par.get('MLB67076748').candidato.numero, 2);
  assert.equal(par.has('MLB999'), false);
  assert.deepEqual(sobraram, []);
});

test('a planilha mostra a tendencia no ranking em relacao a mineracao anterior', () => {
  const { tendenciaNoRanking, textoDaTendenciaExterna } = require('../server/indicadores');
  const anterior = { categorias: [{ produtos: [{ id: 'A', melhor_posicao: 5 }, { id: 'B', melhor_posicao: 2 }, { id: 'C', melhor_posicao: 3 }] }] };
  assert.equal(tendenciaNoRanking({ id: 'A', melhor_posicao: 2 }, anterior), 'Subiu 3 (5º → 2º)');
  assert.equal(tendenciaNoRanking({ id: 'B', melhor_posicao: 4 }, anterior), 'Desceu 2 (2º → 4º)');
  assert.equal(tendenciaNoRanking({ id: 'C', melhor_posicao: 3 }, anterior), 'Estável');
  assert.equal(tendenciaNoRanking({ id: 'D', melhor_posicao: 1 }, anterior), 'Entrou no ranking');
  assert.equal(tendenciaNoRanking({ id: 'A', melhor_posicao: 2 }, null), '', 'sem mineracao anterior nao ha tendencia');
  assert.equal(textoDaTendenciaExterna({ crescimento_percentual: -7 }), '-7%');
  assert.equal(textoDaTendenciaExterna({ tendencia: 'estável' }), 'estável');
  assert.equal(textoDaTendenciaExterna(undefined), '');
});

test('monta a consulta do JoomPulse e le a resposta em colunas', async () => {
  const { consultaJoomPulse, estimativasDoJoomPulse, registrarEstimativas } = require('../server/estimativas');
  const q = JSON.parse(consultaJoomPulse(['MLB100', 'MLB200']));
  assert.deepEqual(q.dimensions, ['MlbProductsSortedByProductId.productId']);
  assert.deepEqual(q.filters[0].values, ['MLB100', 'MLB200']);
  assert.equal(q.limit, 100);

  const resposta = JSON.stringify({
    columns: ['productId', 'catalogOrderCount1w', 'catalogOrderGmv1w', 'reviewsCountMax', 'reviewsRating', 'daysInAd'],
    data: [['MLB100', 843, 37927, 1433, 4.5, 83], ['MLB200', 60, 1372, null, 0, 1174], ['MLB999', 5, 10, 1, 5, 400], [null, 1, 1, 1, 1, 1]],
  });
  const est = estimativasDoJoomPulse(resposta);
  assert.equal(est.length, 3, 'linha sem produto e descartada');
  assert.deepEqual(est[0], { produto_id: 'MLB100', vendas: 843, faturamento: 37927, avaliacoes: 1433, avaliacao: 4.5, dias_de_anuncio: 83 });
  assert.deepEqual(est[1], { produto_id: 'MLB200', vendas: 60, faturamento: 1372, dias_de_anuncio: 1174 }, 'nota zero e nulos ficam de fora');
  assert.throws(() => estimativasDoJoomPulse('nao e json'), /nao e um JSON valido/);
  assert.throws(() => estimativasDoJoomPulse({ columns: ['productId'], data: [] }), /productId e catalogOrderCount1w/);

  const m = await minerarCategoria('MLB1', {});
  registrarEstimativas(m, { fonte: 'JoomPulse', estimativas: est });
  const por = (id) => m.categorias.flatMap((c) => c.produtos).find((p) => p.id === id).estimativa_externa;
  assert.equal(por('MLB100').tendencia, 'anúncio novo com tração (83 dias)');
  assert.equal(por('MLB200').tendencia, undefined, 'anuncio antigo fica sem tendencia');
});

test('em alta compara com a mineracao do periodo e so traz produtos aptos', () => {
  const { emAlta } = require('../server/emalta');
  const produto = (id, posicao, extra) => ({
    id, nome: `Produto ${id}`, categoria: 'Teste', melhor_posicao: posicao,
    sinais: { sem_marca: true, marca_conhecida: false, regulatorio: [] }, ...extra,
  });
  const gravar = (dia, produtos) => {
    const id = `202605${dia}-100000-MLB777`;
    const pasta = path.join(process.env.CONECTA_HUB_SAIDA, id);
    fs.mkdirSync(pasta, { recursive: true });
    fs.writeFileSync(path.join(pasta, 'mineracao.json'), JSON.stringify({
      id, consultado_em: `2026-05-${dia}T10:00:00.000Z`, categoria_raiz: { id: 'MLB777' }, categorias: [{ produtos }],
    }));
  };
  gravar('01', [produto('MLB901', 9), produto('MLB902', 1)]);
  gravar('10', [produto('MLB901', 6), produto('MLB902', 2)]);
  gravar('12', [
    produto('MLB901', 2),
    produto('MLB902', 3),
    produto('MLB903', 4),
    produto('MLB904', 1, { sinais: { sem_marca: false, marca_conhecida: true, regulatorio: [] } }),
  ]);

  const meus = (lista) => lista.filter((p) => /^MLB90\d$/.test(p.id));
  const semana = emAlta({ dias: 7, limite: 100 });
  // 12/05 menos 7 dias cai em 05/05: a base e a mineracao de 01/05, nao a de 10/05.
  assert.deepEqual(meus(semana.subindo).map((p) => [p.id, p.posicao_anterior, p.posicao, p.subiu]), [['MLB901', 9, 2, 7]]);
  assert.deepEqual(meus(semana.entraram).map((p) => p.id), ['MLB903'], 'marca conhecida fica de fora');
  assert.equal(meus(semana.subindo)[0].dias_comparados, 11);

  // Sem 30 dias de historico, usa a mineracao mais antiga e informa o periodo real.
  const mes = emAlta({ dias: 30, limite: 100 });
  assert.equal(meus(mes.subindo)[0].comparado_com, '2026-05-01T10:00:00.000Z');
  assert.ok(mes.menor_periodo_em_dias < 30);
});

test('o script da central e JavaScript valido', () => {
  const html = require('../server/central').centralHtml();
  const js = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
  assert.doesNotThrow(() => new Function(js));
});

test('le a faixa de preco do anuncio do Alibaba em varios formatos', () => {
  const { faixaDePreco } = require('../server/cotacao');
  assert.deepEqual(faixaDePreco('US$ 1.20-1.80'), { min: 1.2, max: 1.8 });
  assert.deepEqual(faixaDePreco('US$ 2,99 – 6,45'), { min: 2.99, max: 6.45 });
  assert.deepEqual(faixaDePreco('$4.50'), { min: 4.5, max: 4.5 });
  assert.deepEqual(faixaDePreco('sob consulta'), {});
});

test('normaliza a resposta do JoomPulse para a Shopee', () => {
  const { itensDaResposta } = require('../server/shopee');
  const itens = itensDaResposta({
    columns: ['itemId', 'shopId', 'itemName', 'categoryL1Name', 'categoryName', 'hasBrand', 'brandName', 'price', 'itemImage', 'sold30Days', 'revenue30Days', 'salesTrend'],
    data: [
      [11, 22, 'Canudo De Silicone', 'Casa e Decoração', 'Canudos', null, null, 5.52, 'sg-111-abc', 40000, 220799.99, 13566.67],
      [33, 44, 'Sabao Liquido', 'Casa e Decoração', 'Detergentes', true, 'OMO', 94.9, 'http://x/y.jpg', 100, 9490, -50],
    ],
  });
  assert.equal(itens.length, 2);
  assert.equal(itens[0].link, 'https://shopee.com.br/product/22/11');
  assert.equal(itens[0].foto, 'https://down-br.img.susercontent.com/file/sg-111-abc');
  assert.equal(itens[0].tem_marca, false);
  assert.equal(itens[0].tendencia, 'subindo');
  assert.equal(itens[0].faturamento_30_dias, 220800);
  assert.equal(itens[1].foto, undefined, 'so aceita o identificador de imagem, nunca um endereco pronto');
  assert.equal(itens[1].tendencia, 'caindo');
});

test('a fila de pedidos valida o tipo, nao repete pendente e registra o resultado', () => {
  const pedidos = require('../server/pedidos');
  assert.throws(() => pedidos.criarPedido({ tipo: 'apagar-tudo' }), /tipo de pedido invalido/);
  assert.throws(() => pedidos.criarPedido({ tipo: 'cotacao', alvo: '../fora' }), /id do pacote/);
  const a = pedidos.criarPedido({ tipo: 'cotacao', alvo: '20260101-100000-MLB1' });
  const b = pedidos.criarPedido({ tipo: 'cotacao', alvo: '20260101-100000-MLB1' });
  assert.equal(a.id, b.id);
  assert.equal(pedidos.concluirPedido(a.id, 'concluido', 'planilhas geradas').situacao, 'concluido');
  assert.equal(pedidos.lerPedidos().filter((p) => p.situacao === 'pendente').length, 0);
});

test('separa os anuncios de Compra Internacional por origem do envio', () => {
  const { origemInternacional, summarizeListings } = require('../server/catalogo');
  const anuncio = (preco, tags, estado, cidade) => ({ item_id: `MLB${Math.round(preco * 100)}`, price: preco, tags, seller_address: { state: { name: estado }, city: { name: cidade } } });
  const eua = anuncio(80, ['cbt_item', 'cbt_fulfillment_us'], 'Texas', 'China Grove');
  const china = anuncio(60, ['cbt_item'], 'Guangdong', 'Shenzhen');
  const outro = anuncio(70, ['cbt_item'], '', '');
  const brasil = anuncio(99, ['kvs_primary'], 'São Paulo', 'São Paulo');
  // "China Grove, Texas" e o centro de distribuicao nos EUA, nao a China.
  assert.equal(origemInternacional(eua), 'estados_unidos');
  assert.equal(origemInternacional(china), 'china');
  assert.equal(origemInternacional(outro), 'outra');
  assert.equal(origemInternacional(brasil), null);
  const r = summarizeListings({ results: [eua, china, outro, brasil, anuncio(120, [], 'Paraná', 'Curitiba')] });
  assert.equal(r.internacional.anuncios, 3);
  assert.equal(r.internacional.china.menor_preco, 60);
  assert.equal(r.internacional.estados_unidos.anuncios, 1);
  assert.equal(r.menor_preco_nacional, 99);
  assert.equal(summarizeListings({ results: [brasil] }).internacional, undefined);
});

test('normaliza o catalogo JoomPro e so aceita enderecos dos dominios esperados', () => {
  const { consultaJoompro, itensDaResposta } = require('../server/joompro');
  const itens = itensDaResposta({
    columns: ['joomproProductId', 'title', 'imageUrl', 'l1CategoryName', 'categoryName', 'joomproPriceAmount', 'minAvailableMoq', 'smallBatchAvailable', 'joomproUrl', 'score', 'productId', 'meliTitle', 'meliPriceMin', 'meliCatalogOrders1m', 'marginality', 'meliUrl'],
    data: [
      ['a1', 'Car vent clip', 'https://cbu01.alicdn.com/x.jpg', 'Automobiles & Motorcycles', 'Interior Mouldings', 1.72, 677, true, 'https://joom.pro/pt-br/products/a1', 0.9007, 'MLB-37', 'Friso Ar Condicionado', 25.87, 34, 0.9335, 'https://produto.mercadolivre.com.br/MLB-37'],
      ['a2', 'Outro', 'https://evil.example/x.jpg', 'Home & Kitchen', 'X', 2, 10, false, 'https://evil.example/p', 0.95, null, null, null, null, null, null],
    ],
  });
  assert.equal(itens.length, 1, 'item com link fora do JoomPro fica de fora');
  assert.equal(itens[0].custo_no_brasil, 1.72);
  assert.equal(itens[0].pedido_minimo, 677);
  assert.equal(itens[0].semelhanca, 0.9007);
  assert.equal(itens[0].mercado_livre.pedidos_estimados_no_mes, 34);
  assert.equal(itens[0].foto, 'https://cbu01.alicdn.com/x.jpg');
  const consulta = JSON.parse(consultaJoompro());
  assert.deepEqual(consulta.order, [['JprProductsMeli.qualityScore', 'desc']], 'nunca ordena por margem');
});

test('a base do Suportify nao afirma vendas e encaminha a cotacao a equipe', () => {
  const { AGENTE, montarBase } = require('../server/suportify');
  const base = montarBase({
    sugestoes: [{ id: 'MLB1', nome: 'Porta   Joias 3 Camadas', categoria: 'Joias', menor_preco: 75.65, ncm: 'posição 42.02' }],
    emAlta: [{ nome: 'Mesa Dobravel', posicao_anterior: 6, posicao: 5 }],
    cotados: [{ nome: 'Relogio De Parede' }],
  });
  assert.match(base, /PERGUNTA: Fale sobre o produto Porta Joias 3 Camadas\nRESPOSTA: .*R\$ 75,65.*MLB1/);
  // Toda linha e uma pergunta, uma resposta ou o separador: nada de titulo solto.
  assert.ok(base.trim().split('\n').every((l) => /^(PERGUNTA: .+|RESPOSTA: .+|#)$/.test(l)));
  assert.match(base, /^PERGUNTA: /);
  assert.match(base, /foi do 6º para o 5º lugar/);
  assert.match(base, /não de quantidade vendida/);
  assert.match(AGENTE.comportamento, /Nunca informe quantidade vendida/);
  assert.match(AGENTE.comportamento, /não feche pedido/);
});

test('o cambio usa a cotacao guardada quando a rede falha e grava a nova quando chega', async () => {
  const { atualizarCambio, cambioGuardado } = require('../server/cambio');
  assert.equal(await atualizarCambio(async () => { throw new Error('sem rede'); }), null);
  const novo = await atualizarCambio(async () => ({ ok: true, json: async () => ({ value: [{ cotacaoCompra: 5.01, cotacaoVenda: 5.0119, dataHoraCotacao: '2026-10-08 13:08:16.814' }] }) }));
  assert.equal(novo.venda, 5.0119);
  assert.equal(novo.cotado_em, '2026-10-08 13:08');
  assert.equal(cambioGuardado().venda, 5.0119);
});

test('Amazon: token so vai a Amazon, e cacheado, e a busca sai no formato da Creators API', async () => {
  const amazon = require('../server/amazon');
  const antes = { ...process.env };
  try {
    delete process.env.AMAZON_CREDENTIAL_ID;
    assert.equal(amazon.configurada(), false);
    await assert.rejects(() => amazon.buscarNaAmazon('relogio', 3, async () => { throw new Error('nao deveria chamar'); }), /nao esta configurada/);

    Object.assign(process.env, { AMAZON_CREDENTIAL_ID: 'id-teste', AMAZON_CREDENTIAL_SECRET: 'segredo-teste', AMAZON_PARTNER_TAG: 'conecta-20' });
    amazon.esquecerToken();
    const chamadas = [];
    const falsa = async (url, op) => {
      chamadas.push({ url, op });
      if (url.endsWith('/auth/o2/token')) return { ok: true, status: 200, json: async () => ({ access_token: 'tok', expires_in: 3600 }) };
      return { ok: true, status: 200, json: async () => ({ searchResult: { items: [{
        asin: 'B0TESTE', detailPageURL: 'https://www.amazon.com.br/dp/B0TESTE?tag=conecta-20',
        itemInfo: { title: { displayValue: 'Relógio de Parede 30cm' } }, images: { primary: { medium: { url: 'https://m.media-amazon.com/images/I/x.jpg' } } },
        offersV2: { listings: [{ price: { money: { amount: 49.9, currency: 'BRL', displayAmount: 'R$ 49,90' } } }] },
        browseNodeInfo: { websiteSalesRank: { salesRank: 1234, displayName: 'Casa' } },
      }] } }) };
    };
    const [item] = await amazon.buscarNaAmazon('Relogio De Parede 30cm', 3, falsa);
    await amazon.buscarNaAmazon('outra busca', 3, falsa);
    assert.deepEqual(item, { asin: 'B0TESTE', titulo: 'Relógio de Parede 30cm', link: 'https://www.amazon.com.br/dp/B0TESTE?tag=conecta-20', foto: 'https://m.media-amazon.com/images/I/x.jpg', preco: 49.9, moeda: 'BRL', ranking_de_vendas: 1234, categoria_do_ranking: 'Casa' });
    assert.equal(chamadas.filter((c) => c.url.endsWith('/auth/o2/token')).length, 1, 'o token e reaproveitado');
    assert.equal(chamadas[0].url, 'https://api.amazon.com/auth/o2/token', 'versao 3.1 cobre o Brasil');
    assert.deepEqual(JSON.parse(chamadas[0].op.body), { grant_type: 'client_credentials', client_id: 'id-teste', client_secret: 'segredo-teste', scope: 'creatorsapi::default' });
    const busca = chamadas[1];
    assert.equal(busca.url, 'https://creatorsapi.amazon/catalog/v1/searchItems');
    assert.equal(busca.op.headers['x-marketplace'], 'www.amazon.com.br');
    assert.equal(busca.op.headers.authorization, 'Bearer tok');
    const corpo = JSON.parse(busca.op.body);
    assert.equal(corpo.partnerTag, 'conecta-20');
    assert.equal(corpo.marketplace, 'www.amazon.com.br');
    assert.ok(corpo.resources.includes('offersV2.listings.price'));
    assert.ok(!busca.op.body.includes('segredo-teste'), 'o segredo nao vai na busca');
    for (const c of chamadas) assert.match(new URL(c.url).hostname, /(^|\.)amazon(\.com)?$|^api\.amazon\.com$|^creatorsapi\.amazon$/);

    process.env.AMAZON_CREDENTIAL_VERSION = '9.9';
    await assert.rejects(() => amazon.compararNaAmazon([], falsa, 0), /AMAZON_CREDENTIAL_VERSION invalida/);
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in antes)) delete process.env[k];
    Object.assign(process.env, antes);
    amazon.esquecerToken();
  }
});

test('Mexico: ids, links e site saem do prefixo do id', () => {
  const { siteDoId } = require('../server/meli');
  const { categoryId, productId, publicLink } = require('../server/catalogo');
  assert.equal(siteDoId('MLM1574'), 'MLM');
  assert.equal(siteDoId('MLB1051'), 'MLB');
  assert.equal(categoryId('mlm1574'), 'MLM1574');
  assert.equal(productId('MLM46085382'), 'MLM46085382');
  assert.throws(() => categoryId('MLA1000'), /invalido/);
  assert.equal(publicLink('MLM46085382').link, 'https://www.mercadolibre.com.mx/p/MLM46085382');
  assert.equal(publicLink('MLM123', 'ITEM').link, 'https://articulo.mercadolibre.com.mx/MLM-123-_JM');
  assert.equal(publicLink('MLB123', 'ITEM').link, 'https://produto.mercadolivre.com.br/MLB-123-_JM');
});

test('tendencias por pais: guarda o que veio e mantem o anterior quando um pais falha', async () => {
  const { atualizarTendencias } = require('../server/tendencias');
  const r = await atualizarTendencias(async (p) => {
    if (p === '/trends/MLC') throw new Error('403');
    return [{ keyword: 'freidora de aire', url: 'https://listado.mercadolibre.cl/freidora' }];
  });
  assert.equal(r.paises.MLM.termos[0].termo, 'freidora de aire');
  assert.equal(r.paises.MLC.termos.length, 0);
  assert.equal(r.paises.MLC.erro, 'nao disponivel');
});

test('Mexico: triagem com marcas locais e orgaos mexicanos', () => {
  const { classificarMarca } = require('../server/marcas');
  const { sinaisRegulatorios } = require('../server/mineracao');
  assert.equal(classificarMarca('Pinol'), 'conhecida');
  assert.equal(classificarMarca('Truper'), 'conhecida');
  assert.deepEqual(sinaisRegulatorios('Audífonos Inalámbricos Bluetooth 5.3', 'MLM').map((r) => r.orgao), ['Telecom (MX)']);
  assert.deepEqual(sinaisRegulatorios('Crema Hidratante Facial 50ml', 'MLM').map((r) => r.orgao), ['COFEPRIS']);
  assert.deepEqual(sinaisRegulatorios('Licuadora 600w 3 Velocidades', 'MLM').map((r) => r.orgao), ['NOM']);
  assert.deepEqual(sinaisRegulatorios('Vapeador Desechable 5000', 'MLM').map((r) => r.orgao), ['Proibido']);
  assert.deepEqual(sinaisRegulatorios('Funda Para Celular Bluetooth', 'MLM').map((r) => r.orgao), ['Telecom (MX)'], 'acessorio so escapa das regras de inicio de nome');
  assert.deepEqual(sinaisRegulatorios('Fone Bluetooth Sem Fio').map((r) => r.orgao), ['Anatel'], 'o Brasil continua com as regras dele');
});

test('cambio guarda o peso mexicano pela conversao do Mercado Livre', async () => {
  const fs2 = require('node:fs');
  const path2 = require('node:path');
  const arquivo = path2.join(path2.dirname(process.env.CONECTA_HUB_SAIDA), 'cambio.json');
  fs2.rmSync(arquivo, { force: true });
  const { atualizarCambio } = require('../server/cambio');
  const r = await atualizarCambio(
    async () => ({ ok: true, json: async () => ({ value: [{ cotacaoCompra: 5.01, cotacaoVenda: 5.02, dataHoraCotacao: '2026-10-21 13:08:00' }] }) }),
    async () => ({ rate: 0.2722, creation_date: '2026-10-21T14:11:12.000+00:00' }),
  );
  assert.equal(r.venda, 5.02);
  assert.equal(r.mxn.venda, 0.2722);
  assert.equal(r.mxn.cotado_em, '2026-10-21 14:11');
});

test('radar: um bloco por mercado, sinais cruzados e Paraguai so com bens de consumo', () => {
  const { montarRadar } = require('../server/radar');
  const r = montarRadar({
    traducoes: { textos: { Toallero: 'Toalheiro' } },
    produtos: [{ id: 'MLM1', nome: 'Toallero', situacao: 'apto', posicao: 2, categoria: 'Hogar', menor_preco: 164, moeda: 'MXN' }],
    emAlta: [{ id: 'MLB9', nome: 'Mesa Dobravel', posicao: 5, posicao_anterior: 6, categoria: 'Casa' }],
    shopee: { itens: [{ nome: 'Cortina Blackout Sala', tendencia: 'subindo', tem_marca: false, vendas_30_dias: 7000, preco: 31 }] },
    tendencias: { paises: {
      MLB: { nome: 'Brasil', termos: [{ termo: 'cortina blackout' }, { termo: 'air fryer' }] },
      MLM: { nome: 'México', termos: [{ termo: 'Air Fryer' }] },
      MLA: { nome: 'Argentina', termos: [] },
    } },
    paraguai: { ano: 2025, ano_anterior: 2024, linhas: [
      { posicao: '71.17', descricao: 'Bijuterias.', valor_usd: 8463680, variacao: 1.17 },
      { posicao: '84.10', descricao: 'Turbinas hidraulicas', valor_usd: 4082121, variacao: 6.2 },
    ] },
  });
  const m = Object.fromEntries(r.mercados.map((x) => [x.id, x]));
  assert.equal(m.brasil.produtos[0].sinal, 'subiu de 6º para 5º');
  assert.equal(m.mexico.produtos[0].moeda, 'MXN', 'sem historico no Mexico, entram os aptos do ranking');
  assert.equal(m.mexico.produtos[0].titulo, 'Toalheiro', 'titulo traduzido');
  assert.deepEqual(m.paraguai.categorias.map((c) => c.codigo), ['71.17'], 'turbina nao e bem de consumo');
  assert.ok(!r.cruzados.some((c) => /^air fryer$/i.test(c.titulo)), 'termo de busca sozinho nao entra');
  assert.ok(!m.argentina, 'pais so com termos de busca fica de fora');
  assert.ok(r.mercados.every((x) => !x.termos), 'nenhum bloco traz termos');
  assert.ok(r.cruzados.some((c) => /Cortina Blackout/.test(c.titulo)), 'Shopee em alta que tambem e busca no Mercado Livre');
  assert.equal(m.amazon.pendente, true);
});

test('aduana do Paraguai: le o CSV em fluxo, fica so com importacao de consumo e compara meses', async () => {
  const { processarMes, tendenciasDaAduana } = require('../server/aduanapy');
  const cab = '﻿"DESPACHO CIFRADO","OPERACION","DESTINACION","PAIS ORIGEN","FOB DOLAR","POSICION ","DESC PARTIDA","MERCADERIA","MARCA ITEM"\n';
  const linha = (op, reg, pais, fob, ncm, merc, marca) => `"x","${op}","${reg}","${pais}","${fob}","${ncm}","Desc ${ncm}","${merc}","${marca}"\n`;
  const arquivo = (linhas) => ({ ok: true, status: 200, body: (async function* () { const t = cab + linhas.join(''); yield new TextEncoder().encode(t.slice(0, 40)); yield new TextEncoder().encode(t.slice(40)); })() });
  const meses = {
    '2026_AGOSTO': [linha('IMPORTACION', 'IC04', 'CN - CHINA', '30000,0', '7117.19.00.000A', 'COLLARES', 'SIN MARCA')],
    '2026_SEPTIEMBRE': [
      linha('IMPORTACION', 'IC04', 'CN - CHINA', '90000,5', '7117.19.00.000A', 'COLLARES, PULSERAS', 'SIN MARCA'),
      linha('IMPORTACION', 'IC04', 'CN - CHINA', '50000,0', '8410.11.00.000B', 'TURBINA', 'ACME'),
      linha('EXPORTACION', 'EC01', 'PY - PARAGUAY', '99999,0', '7117.19.00.000A', 'X', 'Y'),
      linha('IMPORTACION', 'IC04', 'US - ESTADOS UNIDOS', '25000,0', '8518.30.00.000C', 'AURICULARES "PRO"', 'SONIX'),
    ],
  };
  const buscar = async (url) => {
    const nome = Object.keys(meses).find((k) => url.includes(k));
    return nome ? arquivo(meses[nome]) : { ok: false, status: 404 };
  };
  const set = await processarMes(2026, 9, buscar);
  assert.equal(set.ncm.length, 2, 'exportacao e turbina ficam de fora');
  assert.equal(set.ncm[0].ncm, '7117.19.00');
  assert.equal(set.ncm[0].fob_usd, 90001);
  assert.equal(set.ncm[0].origens[0].pais, 'CHINA');
  assert.deepEqual(set.marcas.map((m) => m.marca), ['SONIX'], 'SIN MARCA nao conta como marca');
  assert.equal(await processarMes(2026, 10, buscar), null, 'mes nao publicado devolve null');
  await assert.rejects(() => processarMes(2026, 7, async () => arquivo([linha('EXPORTACION', 'EC01', 'PY - PARAGUAY', '1,0', '7117.19.00.000A', 'X', 'Y')])), /nenhuma importacao/);
  await processarMes(2026, 8, buscar);
  const t = tendenciasDaAduana(new Date(2026, 9, 21));
  assert.equal(t.mes, '2026-09');
  assert.equal(t.comparado_com, '2026-08');
  assert.equal(t.subindo[0].ncm, '7117.19.00');
  assert.equal(t.subindo[0].variacao_mes, 2);
});

test('buscas do Google: le o feed e conta os dias em alta', async () => {
  const { atualizarBuscas } = require('../server/buscasgoogle');
  const feed = '<rss><channel><item><title>halloween</title><ht:approx_traffic>1000+</ht:approx_traffic><ht:news_item><ht:news_item_title>Fiesta</ht:news_item_title><ht:news_item_url>https://abc.com.py/x</ht:news_item_url></ht:news_item></item></channel></rss>';
  const r = await atualizarBuscas(async () => ({ ok: true, text: async () => feed }), new Date('2026-10-21T12:00:00Z'));
  assert.equal(r.paises.PY.itens[0].termo, 'halloween');
  assert.equal(r.paises.PY.itens[0].trafego, '1000+');
  assert.equal(r.paises.PY.itens[0].link, 'https://abc.com.py/x');
  assert.equal(r.paises.PY.itens[0].dias_em_alta, 1);
});

test('importados: separa China e EUA, tira marca e regulado das oportunidades e cruza com a Shopee', () => {
  const { gravarInternacional, lerInternacional } = require('../server/internacional');
  const colunas = ['id', 'productId', 'productName', 'productImage', 'merchantCategoryL1', 'merchantCategoryL2', 'brand', 'adPublishDate',
    'shopCountry', 'priceAmount', 'orderCount1m', 'orderGmv1m', 'soldItem', 'reviewsCountMax', 'reviewsRating'];
  const ml = (linhas) => JSON.stringify({ columns: colunas, data: linhas });
  const agora = new Date('2026-10-21T12:00:00Z');
  gravarInternacional('ml', ml([
    ['MLB1', 'P1', 'Tênis De Corrida Placa De Carbono Unissex', 'https://x/1.webp', 'Calçados', 'Tênis', null, '2026-10-01T00:00:00.000', 'CN', 97.99, 14000, 1, 5000, 300, 4.7],
    ['MLB2', 'P2', 'Tênis De Corrida Placa De Carbono Unissex', 'https://x/2.webp', 'Calçados', 'Tênis', null, '2025-01-01T00:00:00.000', 'CN', 99, 900, 1, 500, 10, 4],
    ['MLB3', 'P3', 'Brinquedo Squishy Animal', null, 'Brinquedos e Hobbies', 'Anti-stress', null, '2025-01-01T00:00:00.000', 'CN', 20, 800, 1, 500, 10, 4],
  ]), agora);
  gravarInternacional('ml-us', ml([
    ['MLB4', 'P4', 'Echo Dot 5ª Geração', null, 'Eletrônicos', 'Áudio', 'AMAZON', '2022-01-01T00:00:00.000', 'US', 400, 200, 1, 10000, 4000, 5],
    ['MLB5', 'P5', 'Centrum Multivitaminico 200 Tabletes', null, 'Saúde', 'Suplementos Alimentares', 'GENERIC', '2026-01-01T00:00:00.000', 'US', 160, 90, 1, 500, 100, 4.9],
    ['MLB6', 'P6', 'Multímetro Digital Recarregável', null, 'Construção', 'Energia', null, '2026-10-02T00:00:00.000', 'US', 400, 100, 1, 100, null, null],
  ]), agora);
  const sh = JSON.stringify({
    columns: ['itemId', 'shopId', 'itemName', 'categoryL1Name', 'categoryName', 'shopName', 'shopLocation', 'hasBrand', 'price', 'sold30Days', 'salesTrend'],
    data: [
      [1, 9, 'Tênis De Corrida Ultraleve Com Placa De Carbono', 'Esportes', 'Tênis de Corrida', 'L', 'Internacional', null, 83, 30000, 50],
      [2, 9, 'Ventilador Portátil', 'Casa', 'Ventiladores', 'L', 'Internacional', null, 58, 10000000, 5],
      [3, 9, 'Capinha Nacional', 'Celulares', 'Capas', 'L', 'São Paulo', null, 10, 5000, 0],
    ],
  });
  gravarInternacional('shopee', sh, agora);
  const p = lerInternacional(agora);
  assert.equal(p.china.total, 2, 'anuncio repetido pelo nome conta uma vez');
  assert.deepEqual(p.china.oportunidades.map((x) => x.titulo), ['Tênis De Corrida Placa De Carbono Unissex']);
  assert.ok(p.china.oportunidades[0].lancamento);
  assert.match(p.china.oportunidades[0].sinal, /estimativa JoomPulse/);
  assert.equal(p.china.regulados[0].regulatorio[0].orgao, 'Inmetro');
  assert.deepEqual(p.eua.oportunidades.map((x) => x.titulo), ['Multímetro Digital Recarregável']);
  assert.deepEqual(p.eua.referencia_de_marca.map((x) => x.marca), ['AMAZON']);
  assert.ok(p.eua.regulados.some((x) => x.regulatorio.some((r) => r.orgao === 'Anvisa')), 'suplemento vai para Anvisa pela categoria');
  assert.equal(p.shopee.total, 1, 'loja nacional fica de fora e venda absurda e descartada');
  assert.equal(p.shopee.descartados_por_leitura_suspeita, 1);
  assert.equal(p.nas_duas_lojas.length, 1);
  assert.match(p.nas_duas_lojas[0].parecido.titulo, /Ultraleve/);
});

test('traducao: guarda o que traduziu, respeita o limite do dia e nao repete', async () => {
  const { traduzirPendentes, traduzido } = require('../server/traducao');
  let chamadas = 0;
  const buscar = async (url) => { chamadas += 1; const q = decodeURIComponent(new URL(url).searchParams.get('q')); return { ok: true, json: async () => ({ responseStatus: 200, responseData: { translatedText: `PT ${q}` } }) }; };
  const agora = new Date('2026-10-21T12:00:00Z');
  assert.equal(await traduzirPendentes(['Juego de llaves', 'Juego de llaves', 'Funda para moto'], 'es', buscar, agora), 2);
  assert.equal(traduzido('Juego de llaves'), 'PT Juego de llaves');
  assert.equal(await traduzirPendentes(['Juego de llaves'], 'es', buscar, agora), 0);
  assert.equal(chamadas, 2, 'o que ja foi traduzido nao vai de novo');
  assert.equal(await traduzirPendentes(['x'.repeat(390), 'y'.repeat(390)].concat(Array.from({ length: 20 }, (_, i) => `${i}`.repeat(300))), 'es', buscar, agora) < 22, true, 'para no limite diario');
});

test('Compras Paraguai: le os mais buscados, ignora patrocinados e conta os dias na lista', async () => {
  const { atualizarComprasParaguai } = require('../server/comprasparaguai');
  const cartao = (id, nome, usd, brl) => `<div class="promocao-produtos-item"><a href="/${nome.toLowerCase().replace(/ /g, '-')}_${id}/"><img src="https://img.test/${id}.webp"/></a>` +
    `<div class="promocao-item-nome"><a href="/x_${id}/">${nome}</a></div><span>US$ ${usd}</span><div class="promocao-item-preco-text">R$ ${brl}</div>` +
    `<a class="btn">12 OFERTAS</a><span>em 5 lojas</span></div>`;
  const pagina = (ids) => '<span>Destaques</span>' + cartao(9, 'Caixa de Som', '219,90', '1.191,86') + '<span>Patrocinado</span>' + cartao(8, 'Patrocinado X', '1,00', '5,00') +
    '<!-- Begin: Mais buscados -->' + ids.map((i) => cartao(i, `Produto ${i}`, '75,50', '409,21')).join('') + '<!-- End: Mais buscados -->';
  const buscar = (ids) => async () => ({ ok: true, text: async () => pagina(ids) });
  await atualizarComprasParaguai(buscar([1, 2]), new Date('2026-11-01T12:00:00Z'));
  const r = await atualizarComprasParaguai(buscar([2, 3]), new Date('2026-11-02T12:00:00Z'));
  assert.deepEqual(r.mais_buscados.map((x) => x.nome), ['Produto 2', 'Produto 3']);
  assert.equal(r.mais_buscados[0].preco_usd, 75.5);
  assert.equal(r.mais_buscados[0].preco_brl, 409.21);
  assert.equal(r.mais_buscados[0].dias_na_lista, 2);
  assert.equal(r.mais_buscados[1].entrou_hoje, true);
  assert.deepEqual(r.destaques.map((x) => x.nome), ['Caixa de Som'], 'patrocinado fica de fora');
  let chamou = false;
  await atualizarComprasParaguai(async () => { chamou = true; return { ok: true, text: async () => '' }; }, new Date('2026-11-02T20:00:00Z'));
  assert.equal(chamou, false, 'uma leitura por dia');
});

test('mais vendidos: genero pelo titulo, origem pelo vendedor e grupos por categoria', () => {
  const { generoDe, gravarMaisVendidos, lerMaisVendidos, origemPeloVendedor } = require('../server/maisvendidos');
  assert.equal(generoDe('Vestido Longo Feminino'), 'Feminino');
  assert.equal(generoDe('Tênis Corrida Masculino e Feminino'), 'Unissex');
  assert.equal(generoDe('Pijama Kigurumi Infantil Menina'), 'Infantil');
  assert.equal(generoDe('Furadeira de Impacto'), 'Sem gênero');
  assert.equal(origemPeloVendedor('CNSHENZHENSHIXIAODONGJIBRR'), 'China');
  assert.equal(origemPeloVendedor('USGLOBALAXISGROUPBRF'), 'Estados Unidos');
  assert.equal(origemPeloVendedor('LOJA TESTE'), undefined);
  const colunas = ['productId', 'buyBoxItemId', 'title', 'brand', 'categoryL1Name', 'categoryL2Name', 'sales1m', 'buyBoxPrice', 'imageUrl', 'meliUrl', 'isInternational'];
  const resposta = (linhas) => JSON.stringify({ columns: colunas, data: linhas });
  const agora = new Date('2026-11-02T12:00:00Z');
  gravarMaisVendidos('ml-internacional', resposta([
    ['MLB901', 'MLB9011', 'Tênis Corrida Feminino', 'GENERIC', 'Calçados', 'Tênis', 900, 99, null, null, true],
    ['MLB902', 'MLB9022', 'Kit Potes Cozinha', null, 'Casa', 'Cozinha', 500, 40, null, null, true],
    ['MLB903', 'MLB9033', 'Sandália Masculina', null, 'Calçados', 'Sandálias', 300, 50, null, null, true],
  ]), agora);
  gravarMaisVendidos('ml-internacional-itens', JSON.stringify({ columns: ['productId', 'itemId', 'sellerName'], data: [['MLB902', 'MLB9022', 'CNYIWUBRR']] }), agora);
  const mv = lerMaisVendidos().marketplaces['ml-internacional'];
  const calcados = mv.categorias.find((c) => c.categoria === 'Calçados');
  assert.ok(calcados.quantidade >= 2 && calcados.vendas_mes >= 1200, 'os dois calcados no mesmo grupo');
  assert.ok(mv.categorias.findIndex((c) => c.categoria === 'Calçados') < mv.categorias.findIndex((c) => c.categoria === 'Casa'), 'categoria que mais vende primeiro');
  assert.equal(mv.itens.find((x) => x.id === 'MLB902').origem, 'China');
  assert.equal(mv.itens.find((x) => x.id === 'MLB901').genero, 'Feminino');
  assert.equal(mv.itens.find((x) => x.id === 'MLB901').marca, undefined, 'GENERIC nao e marca');
});

test('telas antigas leem a busca nova quando ela e mais recente', () => {
  const { gravarMaisVendidos } = require('../server/maisvendidos');
  const colunas = ['itemId', 'sellerId', 'title', 'price', 'sellerName', 'brand', 'categoryL1Name', 'categoryL2Name', 'isInternational', 'itemSales1m', 'itemRevenue1m', 'imageUrl', 'shopeeUrl'];
  gravarMaisVendidos('shopee', JSON.stringify({ columns: colunas, data: [[777, 1, 'Pijama Infantil Dinossauro', 43, 'Loja X', null, 'Moda Infantil', 'Pijamas', true, 50000, 2150000, null, 'https://shopee.com.br/product/1/777']] }), new Date('2099-01-01T00:00:00Z'));
  const s = require('../server/shopee').lerShopee();
  assert.equal(s.consultado_em, '2099-01-01T00:00:00.000Z');
  assert.equal(s.itens[0].nome, 'Pijama Infantil Dinossauro');
  assert.equal(s.itens[0].vendas_30_dias, 50000);
  assert.equal(s.itens[0].local_da_loja, 'Internacional');
});

test('analise de item: grava as partes e resume preco, vendas e custo na China', () => {
  const { definirItem, gravarParte, lerAnalises } = require('../server/analises');
  definirItem('teste-garrafa', { titulo: 'Garrafa Térmica 1L', link: 'https://meli.la/x' });
  const colunasMl = ['productId', 'title', 'categoryL1Name', 'categoryLeafId', 'sales1m', 'buyBoxPrice', 'sellerCount'];
  gravarParte('teste-garrafa', 'ml', JSON.stringify({ columns: colunasMl, data: [['MLB1', 'Garrafa Térmica Inox 1L', 'Casa', 'MLB9', 900, 80, 12], ['MLB2', 'Garrafa Térmica 1 Litro', 'Casa', 'MLB9', 300, 60, 4]] }));
  gravarParte('teste-garrafa', 'china', JSON.stringify({ columns: ['joomproProductId', 'title', 'meliTitle', 'joomproPrice', 'matchScore'], data: [['j1', 'Thermos 1L', 'Garrafa Térmica', 25, 0.91], ['j2', 'Bottle', 'Garrafa', 18, 0.86]] }));
  gravarParte('teste-garrafa', 'buscas', JSON.stringify({ columns: ['keyword', 'keywordGroup'], data: [['garrafa termica', 'search']] }));
  const a = lerAnalises().find((x) => x.id === 'teste-garrafa');
  assert.equal(a.resumo.parecidos_ml, 2);
  assert.equal(a.resumo.vendas_ml_somadas, 1200);
  assert.equal(a.resumo.preco_ml_min, 60);
  assert.equal(a.resumo.preco_ml_max, 80);
  assert.equal(a.resumo.menor_custo_china, 18);
  assert.equal(a.resumo.menor_custo_semelhanca, 0.86);
  assert.equal(a.partes.buscas.itens[0].termo, 'garrafa termica');
  assert.throws(() => gravarParte('../fora', 'ml', '{}'), /id da analise/);
});

test('pedidos do site: entram na fila local e voltam com a situacao', async () => {
  const http = require('node:http');
  const remotos = [{ id: '11111111-2222-3333-4444-555555555555', tipo: 'analise-item', alvo: '', texto: 'garrafa termica', situacao: 'pendente', pedido_local: null }];
  const patches = [];
  const srv = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      if (req.method === 'GET') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(remotos.filter((r) => r.situacao === 'pendente' || r.situacao === 'na fila'))); }
      const mudanca = JSON.parse(corpo);
      patches.push(mudanca);
      Object.assign(remotos[0], mudanca);
      res.statusCode = 204; return res.end();
    });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const antes = { url: process.env.SUPABASE_URL, chave: process.env.SUPABASE_KEY };
  process.env.SUPABASE_URL = `http://127.0.0.1:${srv.address().port}`;
  process.env.SUPABASE_KEY = 'chave-de-teste';
  try {
    const { sincronizarPedidos } = require('../server/supabase');
    const { concluirPedido, lerPedidos } = require('../server/pedidos');
    assert.deepEqual(await sincronizarPedidos(), { novos: 1, devolvidos: 0 });
    const local = lerPedidos().find((p) => p.remoto === remotos[0].id);
    assert.equal(local.texto, 'garrafa termica');
    assert.equal(remotos[0].situacao, 'na fila');
    assert.equal(remotos[0].pedido_local, local.id);
    assert.deepEqual(await sincronizarPedidos(), { novos: 0, devolvidos: 0 }, 'nada muda enquanto o Claude nao conclui');
    concluirPedido(local.id, 'concluido', 'Analise pronta');
    assert.deepEqual(await sincronizarPedidos(), { novos: 0, devolvidos: 1 });
    assert.equal(remotos[0].situacao, 'concluido');
    assert.equal(remotos[0].resultado, 'Analise pronta');
  } finally {
    srv.close();
    if (antes.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = antes.url;
    if (antes.chave === undefined) delete process.env.SUPABASE_KEY; else process.env.SUPABASE_KEY = antes.chave;
  }
});

test('analise de item: classifica as vendas contra a media da categoria', () => {
  const { classificar, definirItem, gravarParte, lerAnalises } = require('../server/analises');
  assert.equal(classificar(100, 40).rotulo, 'vendendo muito bem');
  assert.equal(classificar(50, 40).rotulo, 'vendendo bem');
  assert.equal(classificar(15, 40).rotulo, 'vendendo pouco');
  assert.equal(classificar(4, 40).rotulo, 'vendendo fraco');
  assert.equal(classificar(undefined, 40), undefined);
  definirItem('teste-luz', { titulo: 'Luz', referencia: 'MLB7' });
  gravarParte('teste-luz', 'ml', JSON.stringify({ columns: ['productId', 'title', 'categoryL1Name', 'sales1m', 'buyBoxPrice'], data: [['MLB7', 'Luz Laser Bike', 'Esportes', 4, 60]] }));
  gravarParte('teste-luz', 'categoria', JSON.stringify({ columns: ['categoryName', 'periodDate', 'categoryOrders', 'categoryProductsWithSalesCount', 'categoryAvgTicket'], data: [['Faróis', '2026-11-01', 43221, 1035, 47.4]] }));
  const a = lerAnalises().find((x) => x.id === 'teste-luz');
  assert.equal(a.resumo.media_por_produto_categoria, 41.8);
  assert.equal(a.resumo.item_vendas_mes, 4);
  assert.equal(a.resumo.item_classificacao.rotulo, 'vendendo fraco');
  assert.equal(a.partes.ml.itens[0].classificacao.rotulo, 'vendendo fraco');
});
