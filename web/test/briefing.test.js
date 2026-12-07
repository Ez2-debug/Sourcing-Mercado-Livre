import { test } from 'node:test';
import assert from 'node:assert/strict';
import { margem, montarBriefing, recomendar } from '../src/briefing.js';

test('briefing: margem por unidade com comissao e frete', () => {
  const m = margem(100, 40, { comissao: 0.14, frete: 12 });
  assert.equal(m.lucro, 34);
  assert.equal(Math.round(m.margem * 100), 34);
  assert.equal(margem(undefined, 40), undefined);
});

test('briefing: recomendacao segue a demanda e a margem', () => {
  const base = { menor_custo_pedido_minimo: 35 };
  assert.equal(recomendar({ ...base, item_classificacao: { rotulo: 'vendendo bem' } }, { margem: 0.3 }).nivel, 'priorizar');
  assert.equal(recomendar({ ...base, item_classificacao: { rotulo: 'vendendo fraco' } }, { margem: 0.15 }).nivel, 'testar');
  assert.equal(recomendar({ ...base, item_classificacao: { rotulo: 'vendendo fraco' } }, { margem: 0.02 }).nivel, 'nao-priorizar');
  assert.equal(recomendar({ item_classificacao: { rotulo: 'vendendo pouco' }, menor_custo_pedido_minimo: 5000 }, { margem: 0.2 }).nivel, 'aguardar');
});

test('briefing: texto com as secoes e o aviso de estimativa', () => {
  const a = { item: { titulo: 'Luz Laser', preco: 59.08 }, resumo: { menor_custo_china: 33.41, menor_custo_pedido_minimo: 35, menor_custo_semelhanca: 0.88, item_classificacao: { rotulo: 'vendendo fraco' }, item_vendas_mes: 4 }, partes: {} };
  const b = montarBriefing(a);
  assert.match(b.texto, /BRIEFING — Luz Laser/);
  assert.match(b.texto, /estimativas do JoomPulse/);
  assert.match(b.texto, /RECOMENDAÇÃO/);
  assert.equal(b.margem.lucro, Math.round((59.08 - 59.08 * 0.14 - 12 - 33.41) * 100) / 100);
});
