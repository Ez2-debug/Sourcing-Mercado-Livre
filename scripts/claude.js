#!/usr/bin/env node
'use strict';

/*
 * Atalhos para o Claude Code operar as integracoes que so ele alcanca.
 *
 *   node scripts/claude.js pedidos                         lista os pedidos pendentes
 *   node scripts/claude.js concluir <id> <situacao> <texto>  situacao: concluido | falhou
 *   node scripts/claude.js shopee-consulta                 a consulta para query_cubejs_shopee
 *   node scripts/claude.js shopee-gravar <arquivo.json>    grava a resposta do JoomPulse
 *   node scripts/claude.js shopee-relacionados <arquivo>   itens da Shopee buscados pelo nome dos produtos cotados
 *   node scripts/claude.js joompro-consulta                a consulta para query_cubejs_joompro
 *   node scripts/claude.js joompro-gravar <arquivo.json>   grava a resposta do JoomPulse
 *   node scripts/claude.js internacional-consulta <ml|ml-us|shopee>  consulta ao JoomPulse do que o Brasil compra de fora
 *   node scripts/claude.js internacional-gravar <ml|ml-us|shopee> <arquivo.json>  grava a resposta
 *   node scripts/claude.js mais-vendidos-consultas        as 8 buscas de uma atualizacao completa do JoomPulse
 *   node scripts/claude.js mais-vendidos-gravar <tipo> <arquivo.json>  grava uma busca do JoomPulse
 *       tipos: ml, ml-internacional, ml-internacional-itens, shopee, shopee-internacional, joompro
 *   node scripts/claude.js analise-item <id> <link|-> <nome do produto>   cria ou atualiza uma analise de item
 *   node scripts/claude.js analise-consultas <palavras>   as 4 consultas da analise
 *   node scripts/claude.js analise-gravar <id> <ml|shopee|china|buscas> <arquivo.json>
 *   node scripts/claude.js cotacao <id do pacote>          gera as duas planilhas da cotacao
 *   node scripts/claude.js sincronizar                     envia Shopee e cotacoes ao Supabase
 */

const fs = require('node:fs');
const path = require('node:path');

const servidor = (nome) => require(path.join(__dirname, '..', 'server', nome));

async function main() {
  const [comando, ...resto] = process.argv.slice(2);
  if (comando === 'pedidos') {
    await servidor('supabase').sincronizarPedidos();
    return servidor('pedidos').lerPedidos().filter((p) => p.situacao === 'pendente');
  }
  if (comando === 'concluir') {
    const feito = servidor('pedidos').concluirPedido(resto[0], resto[1], resto.slice(2).join(' '));
    await servidor('supabase').sincronizarPedidos();
    return feito;
  }
  if (comando === 'shopee-consulta') {
    return JSON.parse(servidor('shopee').consultaShopee());
  }
  if (comando === 'shopee-gravar') {
    const gravado = servidor('shopee').gravarShopee(fs.readFileSync(resto[0], 'utf8'));
    return { ...gravado, supabase: await servidor('supabase').sincronizarRetratos() };
  }
  if (comando === 'cotacao') {
    const planilhas = await servidor('cotacao').planilhasDaCotacao(servidor('saida').carregarMineracao(resto[0]));
    return { ...planilhas, supabase: await servidor('supabase').sincronizarRetratos() };
  }
  if (comando === 'shopee-relacionados') {
    const gravado = servidor('shopee').gravarRelacionados(fs.readFileSync(resto[0], 'utf8'));
    return { ...gravado, supabase: await servidor('supabase').sincronizarRetratos() };
  }
  if (comando === 'joompro-consulta') {
    return JSON.parse(servidor('joompro').consultaJoompro());
  }
  if (comando === 'joompro-gravar') {
    const gravado = servidor('joompro').gravarJoompro(fs.readFileSync(resto[0], 'utf8'));
    return { ...gravado, supabase: await servidor('supabase').sincronizarRetratos() };
  }
  if (comando === 'internacional-consulta') {
    return JSON.parse(servidor('internacional').consultaInternacional(resto[0] || 'ml'));
  }
  if (comando === 'internacional-gravar') {
    const gravado = servidor('internacional').gravarInternacional(resto[0], fs.readFileSync(resto[1], 'utf8'));
    return { ...gravado, supabase: await servidor('supabase').sincronizarRetratos() };
  }
  if (comando === 'analise-item') {
    const [id, link, ...nome] = resto;
    return servidor('analises').definirItem(id, { link: link && link !== '-' ? link : undefined, titulo: nome.join(' ') || undefined });
  }
  if (comando === 'analise-consultas') {
    return servidor('analises').consultasDaAnalise(resto.join(' '));
  }
  if (comando === 'analise-gravar') {
    const gravado = servidor('analises').gravarParte(resto[0], resto[1], fs.readFileSync(resto[2], 'utf8'));
    return { ...gravado, supabase: await servidor('supabase').sincronizarRetratos() };
  }
  if (comando === 'mais-vendidos-consultas') {
    return servidor('maisvendidos').CONSULTAS;
  }
  if (comando === 'mais-vendidos-gravar') {
    const gravado = servidor('maisvendidos').gravarMaisVendidos(resto[0], fs.readFileSync(resto[1], 'utf8'));
    return { ...gravado, supabase: await servidor('supabase').sincronizarRetratos() };
  }
  if (comando === 'sincronizar') {
    return (await servidor('supabase').sincronizarRetratos()) || { aviso: 'Supabase nao configurado: defina SUPABASE_URL e SUPABASE_KEY.' };
  }
  throw new Error('comando desconhecido; veja o cabecalho de scripts/claude.js');
}

main().then(
  (r) => { process.stdout.write(JSON.stringify(r, null, 2) + '\n'); },
  (err) => { process.stderr.write(err.message + '\n'); process.exit(1); },
);
