import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agruparResultados, casaTodas, juntarFontes } from '../src/buscaglobal.js';
import { categoriaAmpla } from '../src/categorias.js';

test('busca: todas as palavras, sem acento, plural acha singular', () => {
  assert.ok(casaTodas('Tênis De Corrida Carbon Plate', 'tenis corridas'));
  assert.ok(!casaTodas('Tênis De Corrida', 'tenis feminino'));
});

test('busca: agrupa por fonte e ordena por vendas', () => {
  const lista = juntarFontes({
    maisVendidos: { marketplaces: { shopee: { itens: [{ titulo: 'Batom Matte', vendas_mes: 10 }, { titulo: 'Batom Gloss', vendas_mes: 90 }] } } },
    produtos: { itens: [{ nome: 'Batom Líquido', posicao: 3 }] },
  });
  const g = agruparResultados(lista, 'batom');
  assert.deepEqual(g.map((x) => x.fonte), ['shopee', 'minerado']);
  assert.equal(g[0].itens[0].titulo, 'Batom Gloss');
});

test('categoria ampla pela categoria da fonte ou pelo titulo', () => {
  assert.equal(categoriaAmpla('Calçados, Roupas e Bolsas > Tênis', 'x'), 'Moda e calçados');
  assert.equal(categoriaAmpla('', 'Kit 10 Pincéis Artísticos'), 'Papelaria e escritório');
  assert.equal(categoriaAmpla('', 'Coisa sem nome'), 'Outros');
});

test('busca: link do Mercado Livre procura pelo id do anuncio', async () => {
  const { idsDoTexto } = await import('../src/buscaglobal.js');
  const link = 'https://www.mercadolivre.com.br/up/MLBU6032767770?pdp_filters=item_id%3AMLB8044874204#wid=MLB8044874204';
  assert.deepEqual([...idsDoTexto(link)].sort(), ['MLB8044874204', 'MLBU6032767770']);
  const lista = juntarFontes({ maisVendidos: { marketplaces: { ml: { itens: [{ id: 'MLB111', item_id: 'MLB8044874204', titulo: 'Produto X' }, { id: 'MLB222', titulo: 'Outro' }] } } } });
  const g = agruparResultados(lista, link);
  assert.equal(g.length, 1);
  assert.equal(g[0].itens[0].titulo, 'Produto X');
  assert.equal(agruparResultados(lista, 'MLB-999999999').length, 0);
});
