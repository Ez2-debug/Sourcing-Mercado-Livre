import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  Activity, ArrowDownRight, ArrowUpRight, BookOpenText, Bot, CheckCircle2, CircleAlert, ClipboardList, Download, FileSpreadsheet,
  Factory, Globe, Headset, Radar as IconeRadar, LayoutDashboard, CircleHelp, PackageSearch, RefreshCw, Search, Ship, Minus, Package, Pause, Pickaxe, Play, Plug, ShoppingBag, Store, TrendingUp,
} from 'lucide-react';
import {
  COTACAO_URL, carregarCotacoesCompletas, carregarEmAlta, carregarAmazon, carregarCambio, carregarIntegracoes, carregarRadar, carregarInternacional, carregarMaisVendidos, carregarAnalises, carregarPedidosDoSite, carregarJoompro, carregarSuportify, carregarPacote, carregarPacotes, carregarPedidos, carregarProdutos,
  carregarShopee, carregarVisaoGeral, comSupabase, comandarMinerador, compararNaAmazon, criarPedido, gerarPlanilhas, supabase,
} from './fonte.js';
import { Aviso, Botao, Card, CardTitulo, Carregando, Indicador, Selo, Tabela } from './ui.jsx';
import { TIPOS_DE_RAZAO, faixaDePreco, montarRazao } from './razao.js';
import { baixarPlanilha } from './planilha.js';
import { CATEGORIAS, categoriaAmpla } from './categorias.js';
import { ComoFunciona, JanelaDeAjuda } from './ajuda.jsx';
import { agruparResultados, idsDoTexto, juntarFontes } from './buscaglobal.js';
import { createPortal } from 'react-dom';
import { PREMISSAS_PADRAO, montarBriefing } from './briefing.js';

/* ------------------------------------------------------------------ */
/* Apoio                                                               */
/* ------------------------------------------------------------------ */

const reais = (v) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '');
// Preco na moeda do pais do anuncio (reais no Brasil, pesos no Mexico).
const dinheiro = (v, moeda) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { style: 'currency', currency: moeda || 'BRL' }) : '');
const inteiro = (v) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }) : '');
const dia = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

function hora(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? h : `${dia(iso)} ${h}`;
}

// Fotos e links vem de fora: so entram na pagina os enderecos esperados.
const CDNS = /^https:\/\/[a-z0-9.-]+\.(mlstatic\.com|susercontent\.com|alicdn\.com|joomprocdn\.net|media-amazon\.com|ssl-images-amazon\.com)\//i;
// Fotos do Compras Paraguai: so a pasta de midia do site dentro do armazenamento da Linode.
const FOTOS_COMPRAS_PARAGUAI = /^https:\/\/(bucket-prod\.)?us-ord-10\.linodeobjects\.com\/(bucket-prod\/)?site\/media\/fotos\//i;
const fotoSegura = (u) => (typeof u === 'string' && (CDNS.test(u) || FOTOS_COMPRAS_PARAGUAI.test(u)) ? u : null);
const linkSeguro = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : null);

// Texto digitado na busca do topo. As telas de lista filtram por ele.
const Busca = createContext('');
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Devolve uma funcao que diz se algum dos textos contem todas as palavras da busca.
function useBusca() {
  const termos = semAcento(useContext(Busca)).split(/\s+/).filter(Boolean);
  return (...textos) => {
    if (!termos.length) return true;
    const alvo = semAcento(textos.join(' '));
    return termos.every((t) => alvo.includes(t));
  };
}

// Carrega ao abrir e a cada `intervalo` ms; `recarregar` busca de novo na hora.
function useDados(carregar, intervalo) {
  const [estado, setEstado] = useState({ dados: null, erro: null, carregando: true });
  const [volta, setVolta] = useState(0);
  useEffect(() => {
    let vivo = true;
    const buscar = () => carregar().then(
      (dados) => vivo && setEstado({ dados, erro: null, carregando: false }),
      (err) => vivo && setEstado((e) => ({ dados: e.dados, erro: err.message, carregando: false })),
    );
    buscar();
    const t = intervalo ? setInterval(buscar, intervalo) : null;
    return () => { vivo = false; clearInterval(t); };
  }, [carregar, intervalo, volta]);
  return { ...estado, recarregar: () => setVolta((v) => v + 1) };
}

function Foto({ src, grande }) {
  const ok = fotoSegura(src);
  const classe = grande ? 'h-36 w-full' : 'size-12';
  return ok
    ? <img className={`${classe} shrink-0 rounded-md border bg-white object-contain`} src={ok} alt="" loading="lazy" referrerPolicy="no-referrer" />
    : <div className={`${classe} grid shrink-0 place-items-center rounded-md border bg-muted text-[10px] text-muted-foreground`}>sem foto</div>;
}

function Nome({ nome, link }) {
  const href = linkSeguro(link);
  return href
    ? <a className="font-medium text-foreground underline-offset-2 hover:text-primary hover:underline" href={href} target="_blank" rel="noopener noreferrer">{nome}</a>
    : <span className="font-medium">{nome}</span>;
}

function Estado({ erro, carregando, dados }) {
  if (carregando && !dados) return <Carregando />;
  if (erro && !dados) return <Aviso>{erro}</Aviso>;
  return erro ? <Aviso>{erro}</Aviso> : null;
}

/* ------------------------------------------------------------------ */
/* Login                                                               */
/* ------------------------------------------------------------------ */

function Marca({ sub }) {
  return (
    <div className="flex items-center gap-2.5">
      {/* Um conteiner visto de lado: a marca do trabalho, sem enfeite. */}
      <svg viewBox="0 0 32 32" className="size-8 shrink-0 text-primary" aria-hidden="true">
        <rect x="2" y="8" width="28" height="16" rx="1.5" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M8 11v10M12.5 11v10M17 11v10M21.5 11v10M26 11v10" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold tracking-tight">Conecta <span className="font-normal">Market Sourcing</span></span>
        <span className="block font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">{sub}</span>
      </span>
    </div>
  );
}

// O Supabase devolve motivos diferentes para a recusa; cada um pede uma acao diferente.
function motivoDoLogin(error) {
  const m = String(error.message || '');
  if (/invalid login credentials/i.test(m)) return 'E-mail ou senha não conferem. O acesso é criado pelo administrador; não é a senha do GitHub nem a do Supabase.';
  if (/email not confirmed/i.test(m)) return 'Este e-mail ainda não foi confirmado. Peça ao administrador para confirmar o usuário.';
  if (/api key|apikey|jwt/i.test(m)) return 'O site está com a chave pública do Supabase errada. Avise o administrador.';
  if (/failed to fetch|network/i.test(m)) return 'Não consegui falar com o servidor. Confira a conexão e tente de novo.';
  return `Não foi possível entrar: ${m || 'erro desconhecido'}.`;
}

function Login() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar(ev) {
    ev.preventDefault();
    setEnviando(true);
    setErro(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) setErro(motivoDoLogin(error));
    setEnviando(false);
  }

  const campo = 'h-9 rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/40';
  return (
    <div className="grid min-h-screen place-items-center p-4">
      <form className="grid w-full max-w-sm gap-4 rounded-lg border bg-card p-6 shadow-xs" onSubmit={entrar}>
        <Marca sub="Produtos em alta para importar" />
        <label className="grid gap-1 text-sm text-muted-foreground">E-mail
          <input className={campo} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm text-muted-foreground">Senha
          <input className={campo} type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        {erro && <Aviso>{erro}</Aviso>}
        <Botao variante="primario" disabled={enviando}>{enviando ? 'Entrando' : 'Entrar'}</Botao>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Painel                                                              */
/* ------------------------------------------------------------------ */

function duracao(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const dois = (n) => String(n).padStart(2, '0');
  return `${dois(Math.floor(s / 60))}:${dois(s % 60)}`;
}

function Minerador({ d, recarregar }) {
  const [, tic] = useState(0);
  useEffect(() => { const t = setInterval(() => tic((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const minerando = d.situacao === 'minerando';
  const pausado = d.situacao === 'pausado';
  const mandar = (nome) => comandarMinerador(nome).then(recarregar, recarregar);
  let rotulo = 'Próxima mineração em';
  let relogio = d.proxima_em ? duracao(new Date(d.proxima_em).getTime() - Date.now()) : '--:--';
  if (minerando && d.atual) { rotulo = 'Minerando há'; relogio = duracao(Date.now() - new Date(d.atual.iniciado_em).getTime()); }
  if (pausado) { rotulo = 'Mineração pausada'; relogio = '--:--'; }
  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-center gap-4">
        <div className="mr-auto min-w-0">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className={`size-2 rounded-full ${pausado ? 'bg-warning' : 'bg-success'} ${minerando ? 'pulsa' : ''}`} />
            {minerando ? 'Minerando agora no Mercado Livre' : pausado ? 'Minerador pausado' : 'Minerador ativo'}
          </div>
          <div className="mt-1 text-xl font-semibold tracking-tight break-words">{minerando && d.atual ? d.atual.caminho : 'Aguardando a próxima categoria da fila'}</div>
        </div>
        <div className="text-right">
          <div className="text-xs text-muted-foreground">{rotulo}</div>
          <div className="text-3xl font-semibold tabular-nums">{relogio}</div>
        </div>
        <div className="flex gap-2">
          <Botao onClick={() => mandar(pausado ? 'retomar' : 'pausar')}>{pausado ? <Play className="size-4" /> : <Pause className="size-4" />}{pausado ? 'Retomar' : 'Pausar'}</Botao>
          <Botao variante="primario" disabled={minerando} onClick={() => mandar('minerar-agora')}><Pickaxe className="size-4" />Minerar agora</Botao>
        </div>
      </div>
      <div className={`mt-4 h-1.5 rounded-full bg-accent ${minerando ? 'ao-vivo' : ''}`} />
    </Card>
  );
}

function Painel() {
  const { dados: d, erro, carregando, recarregar } = useDados(carregarVisaoGeral, 5000);
  if (!d) return <Estado erro={erro} carregando={carregando} dados={d} />;
  return (
    <>
      {erro && <Aviso>{erro}</Aviso>}
      {d.demonstracao && <Minerador d={d} recarregar={recarregar} />}
      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
        <Indicador rotulo="Categorias mineradas hoje" valor={d.hoje.categorias} nota={d.ultima_mineracao ? `última às ${hora(d.ultima_mineracao)}` : 'nenhuma ainda'} icone={Activity} />
        <Indicador rotulo="Produtos lidos hoje" valor={d.hoje.produtos} nota="com detalhe de catálogo" icone={Package} />
        <Indicador rotulo="Aptos para cotação" valor={d.hoje.aptos} nota="sem marca conhecida nem alerta" icone={CheckCircle2} />
        <Indicador rotulo="Categorias acompanhadas" valor={d.categorias_acompanhadas} nota="mineradas em rodízio" icone={ClipboardList} />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardTitulo titulo="Sugestões de hoje" descricao="Aptos com maior prioridade de triagem. Prioridade é regra de triagem, não medida de demanda." />
          <div className="grid gap-3">
            {!d.hoje.sugestoes.length && <p className="text-sm text-muted-foreground">Ainda não há produto apto minerado hoje.</p>}
            {d.hoje.sugestoes.map((s) => (
              <div className="flex items-center gap-3" key={s.id || s.link || s.nome}>
                <Foto src={s.foto} />
                <div className="min-w-0 text-sm">
                  <div className="break-words"><Nome nome={s.nome} link={s.link} /></div>
                  <p className="text-xs text-muted-foreground">{[s.categoria, reais(s.menor_preco), `prioridade ${s.prioridade}`, s.ncm ? `NCM sugerida ${s.ncm}` : ''].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <CardTitulo titulo="Últimas minerações" descricao="Cada categoria é lida de novo a cada ciclo; é isso que forma o histórico de ranking." />
          <Tabela colunas={[{ titulo: 'Horário' }, { titulo: 'Categoria' }, { titulo: 'Produtos', num: true }, { titulo: 'Aptos', num: true }]} vazio={!d.historico.length && 'Nenhuma mineração ainda.'}>
            {d.historico.map((h) => (
              <tr key={h.id}><td className="whitespace-nowrap">{hora(h.quando)}</td><td>{h.categoria}</td><td className="text-right tabular-nums">{h.produtos}</td><td className="text-right tabular-nums">{h.aptos}</td></tr>
            ))}
          </Tabela>
        </Card>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Em alta                                                             */
/* ------------------------------------------------------------------ */

const textoDoPedido = (p) => `Quero cotar a importação deste produto: ${p.nome} (${p.id})${p.link ? ` ${p.link}` : ''}`;

function Cotar({ produto }) {
  const [copiado, setCopiado] = useState(false);
  if (COTACAO_URL) {
    return <a className="mt-auto inline-flex h-8 items-center justify-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:brightness-110" href={COTACAO_URL.replace('{pedido}', encodeURIComponent(textoDoPedido(produto)))} target="_blank" rel="noopener noreferrer">Cotar importação</a>;
  }
  const copiar = () => navigator.clipboard.writeText(textoDoPedido(produto)).then(() => {
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1500);
  });
  return <Botao pequeno className="mt-auto" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar pedido de cotação'}</Botao>;
}

function CartaoDeProduto({ p }) {
  return (
    <article className="flex flex-col gap-2 rounded-lg border bg-card p-3 shadow-xs">
      <Foto src={p.foto} grande />
      {p.subiu
        ? <Selo tom="ok" className="self-start"><ArrowUpRight className="size-3" />{p.subiu} · {p.posicao_anterior}º → {p.posicao}º</Selo>
        : <Selo tom="primario" className="self-start">Entrou em {p.posicao}º</Selo>}
      <div className="text-sm break-words"><Nome nome={p.nome} link={p.link} /></div>
      {typeof p.menor_preco === 'number' && <div className="text-lg font-semibold tabular-nums">{dinheiro(p.menor_preco, p.moeda)}</div>}
      <p className="text-xs text-muted-foreground">{[p.categoria, p.ncm ? `NCM sugerida ${p.ncm}` : '', `comparado com ${dia(p.comparado_com)}`].filter(Boolean).join(' · ')}</p>
      <Cotar produto={p} />
    </article>
  );
}

function resumoDaAlta(a) {
  if (!a.categorias_comparadas) return 'Ainda não há duas minerações da mesma categoria para comparar. O histórico começa a aparecer no segundo ciclo.';
  let t = `${a.categorias_comparadas} categorias comparadas · ${a.total_subindo} produtos aptos subiram · ${a.total_entraram} entraram.`;
  if (a.menor_periodo_em_dias !== null && a.menor_periodo_em_dias < a.dias_pedidos) {
    t += ` O histórico ainda é mais curto que ${a.dias_pedidos} dias: há categoria comparada com ${a.menor_periodo_em_dias.toLocaleString('pt-BR')} dia(s) atrás. A data de comparação aparece em cada produto.`;
  }
  if (a.categorias_sem_historico) t += ` ${a.categorias_sem_historico} categorias ainda têm uma mineração só.`;
  return t;
}

function Alternador({ opcoes, valor, aoMudar }) {
  return (
    <span className="inline-flex overflow-hidden rounded-md border">
      {opcoes.map(([v, rotulo]) => (
        <button key={String(v)} aria-pressed={valor === v} onClick={() => aoMudar(v)} className={`h-8 px-3 text-xs font-medium ${valor === v ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'}`}>{rotulo}</button>
      ))}
    </span>
  );
}

function EmAlta() {
  const [dias, setDias] = useState(7);
  const carregar = useCallback(() => carregarEmAlta(dias), [dias]);
  const { dados: a, erro, carregando } = useDados(carregar, 0);
  const grade = 'grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3';
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <p className="mr-auto text-sm text-muted-foreground">{a ? resumoDaAlta(a) : ''}</p>
        <Alternador opcoes={[[7, '7 dias'], [30, '30 dias']]} valor={dias} aoMudar={setDias} />
      </div>
      <Estado erro={erro} carregando={carregando} dados={a} />
      {a && (
        <>
          <h2 className="mb-2 text-base font-semibold">Subindo no ranking</h2>
          <div className={`${grade} mb-6`}>
            {!a.subindo.length && <p className="text-sm text-muted-foreground">Nenhum produto apto subiu no período.</p>}
            {a.subindo.map((p) => <CartaoDeProduto key={p.id} p={p} />)}
          </div>
          <h2 className="mb-2 text-base font-semibold">Entraram entre os mais bem colocados</h2>
          <div className={grade}>
            {!a.entraram.length && <p className="text-sm text-muted-foreground">Nenhum produto apto entrou no período.</p>}
            {a.entraram.map((p) => <CartaoDeProduto key={p.id} p={p} />)}
          </div>
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Mercado Livre                                                       */
/* ------------------------------------------------------------------ */

const SITUACOES = {
  apto: ['ok', 'Apto para cotação'],
  marca_registrada: ['alerta', 'Marca conhecida'],
  regulado: ['alerta', 'Alerta regulatório'],
  proibido: ['erro', 'Proibido'],
};

function MercadoLivre({ site = 'MLB' }) {
  const [soAptos, setSoAptos] = useState(true);
  const { dados: d, erro, carregando } = useDados(carregarProdutos, 60000);
  const casa = useBusca();
  const itens = d ? d.itens.filter((p) => String(p.id).startsWith(site) && (!soAptos || p.situacao === 'apto') && casa(p.nome, p.categoria, p.id)) : [];
  return (
    <Card>
      <CardTitulo
        titulo="Produtos minerados hoje"
        descricao="Ranking de mais vendidos por categoria, pela API oficial. A API informa posição, não quantidade; vendas e avaliações são estimativas do JoomPulse quando registradas."
        acao={<Alternador opcoes={[[true, 'Só aptos'], [false, 'Todos']]} valor={soAptos} aoMudar={setSoAptos} />}
      />
      <Estado erro={erro} carregando={carregando} dados={d} />
      {d && (
        <Tabela
          colunas={[{ titulo: 'Produto' }, { titulo: 'Posição', num: true }, { titulo: 'Menor preço', num: true }, { titulo: 'Triagem' }, { titulo: 'NCM sugerida' }, { titulo: 'Vendas est.', num: true }, { titulo: 'Avaliações', num: true }]}
          vazio={!itens.length && 'Nenhum produto minerado hoje com esse filtro.'}
        >
          {itens.map((p) => (
            <tr key={`${p.mineracao_id}-${p.id}`}>
              <td className="min-w-64"><div className="flex items-center gap-3"><Foto src={p.foto} /><div className="min-w-0"><div className="break-words"><Nome nome={p.nome} link={p.link} /></div><div className="text-xs text-muted-foreground">{p.categoria}</div></div></div></td>
              <td className="text-right tabular-nums">{p.posicao}º</td>
              <td className="text-right whitespace-nowrap tabular-nums">{dinheiro(p.menor_preco, p.moeda)}</td>
              <td><Selo tom={(SITUACOES[p.situacao] || ['neutro'])[0]}>{(SITUACOES[p.situacao] || [null, p.situacao])[1]}</Selo></td>
              <td className="whitespace-nowrap">{p.ncm || ''}</td>
              <td className="text-right tabular-nums" title={p.fonte_da_estimativa || ''}>{inteiro(p.vendas_estimadas)}</td>
              <td className="text-right tabular-nums">{inteiro(p.avaliacoes)}{p.nota ? <span className="text-muted-foreground"> · {p.nota}</span> : null}</td>
            </tr>
          ))}
        </Tabela>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Mercado Livre: Compra Internacional                                 */
/* ------------------------------------------------------------------ */

const ORIGENS = {
  china: ['China', 'Anúncios de Compra Internacional com endereço de vendedor na China.'],
  estados_unidos: ['Estados Unidos', 'Anúncios de Compra Internacional enviados dos Estados Unidos, inclusive pelo centro de distribuição do Mercado Livre no Texas.'],
};

function Internacional({ origem }) {
  const { dados: d, erro, carregando } = useDados(carregarProdutos, 60000);
  const [rotulo, explicacao] = ORIGENS[origem];
  const itens = d ? d.itens.filter((p) => p.internacional && p.internacional[origem]) : [];
  return (
    <Card>
      <CardTitulo
        titulo={`Compra Internacional · ${rotulo}`}
        descricao={`${explicacao} A origem é de onde o produto é enviado, não a nacionalidade do vendedor. Só entram produtos do ranking minerado que têm ao menos um anúncio internacional.`}
      />
      <Estado erro={erro} carregando={carregando} dados={d} />
      {d && (
        <Tabela
          colunas={[{ titulo: 'Produto' }, { titulo: 'Posição', num: true }, { titulo: `Menor preço · ${rotulo}`, num: true }, { titulo: 'Menor preço no Brasil', num: true }, { titulo: 'Anúncios internacionais', num: true }, { titulo: 'Triagem' }, { titulo: 'NCM sugerida' }]}
          vazio={!itens.length && `Nenhum produto minerado nas últimas leituras tem anúncio internacional com envio de ${rotulo}.`}
        >
          {itens.map((p) => {
            const g = p.internacional[origem];
            return (
              <tr key={`${p.mineracao_id}-${p.id}`}>
                <td className="min-w-64"><div className="flex items-center gap-3"><Foto src={p.foto} /><div className="min-w-0"><div className="break-words"><Nome nome={p.nome} link={p.link} /></div><div className="text-xs text-muted-foreground">{p.categoria}</div></div></div></td>
                <td className="text-right tabular-nums">{p.posicao}º</td>
                <td className="text-right whitespace-nowrap tabular-nums">{linkSeguro(g.link) ? <a className="underline-offset-2 hover:text-primary hover:underline" href={g.link} target="_blank" rel="noopener noreferrer">{reais(g.menor_preco)}</a> : reais(g.menor_preco)}</td>
                <td className="text-right whitespace-nowrap tabular-nums">{reais(p.menor_preco_nacional)}</td>
                <td className="text-right tabular-nums">{g.anuncios}</td>
                <td><Selo tom={(SITUACOES[p.situacao] || ['neutro'])[0]}>{(SITUACOES[p.situacao] || [null, p.situacao])[1]}</Selo></td>
                <td className="whitespace-nowrap">{p.ncm || ''}</td>
              </tr>
            );
          })}
        </Tabela>
      )}
    </Card>
  );
}

// Compra Internacional: mais vendidos (JoomPulse) por categoria e, abaixo, o
// que apareceu como internacional no ranking minerado.
const InternacionalChina = () => <><MaisVendidos tipoFixo="ml-internacional" origemFixa="China" /><div className="mt-4"><Internacional origem="china" /></div></>;
const InternacionalEua = () => <><MaisVendidos tipoFixo="ml-internacional" origemFixa="Estados Unidos" /><div className="mt-4"><Internacional origem="estados_unidos" /></div></>;

/* ------------------------------------------------------------------ */
/* China pelo JoomPro                                                  */
/* ------------------------------------------------------------------ */

const percentual = (v) => (typeof v === 'number' ? `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%` : '');

function China() {
  const [soLotePequeno, setSoLotePequeno] = useState(false);
  const { dados: d, erro, carregando } = useDados(carregarJoompro, 60000);
  const casa = useBusca();
  const itens = d ? d.itens.filter((p) => (!soLotePequeno || p.lote_pequeno) && casa(p.titulo, p.categoria, (p.mercado_livre || {}).titulo)) : [];
  return (
    <Card>
      <CardTitulo
        titulo="Importação da China pelo JoomPro"
        descricao={d && d.consultado_em
          ? `Leitura de ${hora(d.consultado_em)}, do catálogo JoomPro pelo JoomPulse. Produtos que podem ser importados, com o produto do Mercado Livre mais parecido.`
          : (comSupabase ? 'Ainda não há leitura publicada.' : 'Ainda sem leitura. Os dados vêm do JoomPulse, que só o Claude alcança: peça a atualização.')}
        acao={<div className="flex flex-wrap items-center gap-2"><Alternador opcoes={[[false, 'Todos'], [true, 'Lote pequeno']]} valor={soLotePequeno} aoMudar={setSoLotePequeno} /><PedirAoClaude pedido={{ tipo: 'joompro' }} rotulo="Pedir atualização" /></div>}
      />
      <Estado erro={erro} carregando={carregando} dados={d} />
      {d && d.itens.length > 0 && (
        <ul className="mb-4 list-disc space-y-1 rounded-md bg-warning-soft py-2 pr-3 pl-7 text-xs text-warning">
          <li>O par com o Mercado Livre é automático, por semelhança de foto e título. Mesmo com semelhança de 0,90 ou mais, só cerca de um par em três é de fato o mesmo produto: confira antes de usar a margem.</li>
          <li>O custo é o custo posto no Brasil (frete, seguro e impostos incluídos) no menor preço entre as faixas de quantidade. No pedido mínimo o preço é maior.</li>
          <li>Os pedidos do Mercado Livre são estimativa do JoomPulse. A margem não desconta comissão do marketplace nem imposto de renda.</li>
        </ul>
      )}
      {d && (
        <Tabela
          colunas={[{ titulo: 'Produto no JoomPro' }, { titulo: 'Custo no Brasil', num: true }, { titulo: 'Pedido mínimo', num: true }, { titulo: 'Par no Mercado Livre' }, { titulo: 'Semelhança', num: true }, { titulo: 'Menor preço ML', num: true }, { titulo: 'Margem', num: true }, { titulo: 'Pedidos est./mês', num: true }]}
          vazio={!itens.length && 'Nenhum produto nesta leitura.'}
        >
          {itens.map((p) => {
            const ml = p.mercado_livre || {};
            return (
              <tr key={p.id}>
                <td className="min-w-64"><div className="flex items-center gap-3"><Foto src={p.foto} /><div className="min-w-0"><div className="break-words"><Nome nome={p.titulo || 'Sem título'} link={p.link} /></div><div className="text-xs text-muted-foreground">{p.categoria}</div></div></div></td>
                <td className="text-right whitespace-nowrap tabular-nums">{reais(p.custo_no_brasil)}</td>
                <td className="text-right tabular-nums">{inteiro(p.pedido_minimo)}{p.lote_pequeno ? <div><Selo tom="primario">lote pequeno</Selo></div> : null}</td>
                <td className="min-w-56 text-sm"><div className="break-words"><Nome nome={ml.titulo || ml.id || ''} link={ml.link} /></div><div className="text-xs text-muted-foreground">{ml.categoria}</div></td>
                <td className="text-right tabular-nums">{typeof p.semelhanca === 'number' ? p.semelhanca.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''}</td>
                <td className="text-right whitespace-nowrap tabular-nums">{reais(ml.menor_preco)}</td>
                <td className="text-right tabular-nums">{percentual(p.margem)}</td>
                <td className="text-right tabular-nums">{inteiro(ml.pedidos_estimados_no_mes)}</td>
              </tr>
            );
          })}
        </Tabela>
      )}
    </Card>
  );
}

const MercadoLivreBrasil = () => <MercadoLivre site="MLB" />;
const MercadoLivreMexico = () => <MercadoLivre site="MLM" />;

/* ------------------------------------------------------------------ */
/* Radar de tendencias                                                 */
/* ------------------------------------------------------------------ */

function ItemDoRadar({ item }) {
  const valor = typeof item.preco === 'number' ? dinheiro(item.preco, item.moeda) : (item.valor_usd ? `US$ ${inteiro(item.valor_usd)}` : '');
  return (
    <li className="flex items-center gap-3 py-2">
      {item.foto ? <Foto src={item.foto} /> : <div className="grid size-12 shrink-0 place-items-center rounded-md bg-muted text-[10px] text-muted-foreground">{item.codigo ? `NCM ${item.codigo.slice(0, 5)}` : '—'}</div>}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium" title={item.titulo}>{item.link ? <Nome nome={item.titulo} link={item.link} /> : item.titulo}</div>
        <div className="truncate text-xs text-muted-foreground" title={item.sinal}>{item.sinal}</div>
      </div>
      {valor && <div className="shrink-0 text-right text-sm font-semibold tabular-nums">{valor}</div>}
    </li>
  );
}

// Um mercado do radar: 5 produtos e o resto atras de "ver todos".
function CartaoDoMercado({ m, itens }) {
  const [todos, setTodos] = useState(false);
  const [info, setInfo] = useState(false);
  const mostrar = todos ? itens : itens.slice(0, 5);
  return (
    <Card className="flex flex-col p-4">
      <div className="mb-1 flex items-center gap-2">
        <h2 className="mr-auto truncate text-sm font-semibold">{m.mercado}</h2>
        {m.pendente && <Selo tom="alerta">aguardando</Selo>}
        <span className="text-xs text-muted-foreground tabular-nums">{itens.length}</span>
        {(m.aviso || m.fonte) && (
          <button onClick={() => setInfo(!info)} aria-expanded={info} aria-label="Sobre esta fonte"
            className="grid size-6 place-items-center rounded-sm border text-xs text-muted-foreground hover:bg-muted">i</button>
        )}
      </div>
      {info && <p className="mb-2 rounded-md bg-muted p-2 text-xs text-muted-foreground">{[m.fonte, m.aviso].filter(Boolean).join('. ')}</p>}
      {mostrar.length > 0
        ? <ul className="divide-y">{mostrar.map((p) => <ItemDoRadar key={p.titulo + (p.link || p.codigo || '')} item={p} />)}</ul>
        : <p className="py-4 text-sm text-muted-foreground">Nada nesta categoria.</p>}
      {itens.length > 5 && (
        <button onClick={() => setTodos(!todos)} className="mt-2 self-start text-xs font-medium text-primary hover:underline">
          {todos ? 'mostrar menos' : `ver todos (${itens.length})`}
        </button>
      )}
    </Card>
  );
}

function Radar() {
  const { dados: d, erro, carregando } = useDados(carregarRadar, 0);
  const [categoria, setCategoria] = useState('todas');
  const daCategoria = (p) => categoria === 'todas' || categoriaAmpla(p.detalhe, p.titulo) === categoria;
  const mercados = d ? d.mercados.map((m) => ({ m, itens: [...(m.produtos || []), ...(m.categorias || [])].filter(daCategoria) })) : [];
  const cruzados = d ? d.cruzados.filter(daCategoria) : [];
  // So as categorias que tem produto nesta leitura, com a contagem.
  const contagem = {};
  if (d) for (const m of d.mercados) for (const p of [...(m.produtos || []), ...(m.categorias || []), ...d.cruzados]) {
    const c = categoriaAmpla(p.detalhe, p.titulo);
    contagem[c] = (contagem[c] || 0) + 1;
  }
  const opcoes = CATEGORIAS.filter((c) => contagem[c]);
  return (
    <>
      <Estado erro={erro} carregando={carregando} dados={d} />
      {d && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Categoria</span>
              <select value={categoria} onChange={(e) => setCategoria(e.target.value)}
                className="h-9 rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/40">
                <option value="todas">Todas</option>
                {opcoes.map((c) => <option key={c} value={c}>{c} ({contagem[c]})</option>)}
              </select>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {opcoes.slice(0, 6).map((c) => (
                <button key={c} onClick={() => setCategoria(categoria === c ? 'todas' : c)} aria-pressed={categoria === c}
                  className={`rounded-sm border px-3 py-1 text-xs ${categoria === c ? 'border-primary bg-accent text-primary' : 'text-muted-foreground hover:bg-muted'}`}>{c}</button>
              ))}
            </div>
          </div>
          {cruzados.length > 0 && (
            <Card className="mb-4 p-4">
              <h2 className="mb-1 text-sm font-semibold">Em alta em mais de um mercado</h2>
              <ul className="grid divide-y md:grid-cols-2 md:gap-x-6 md:divide-y-0">{cruzados.map((c) => <ItemDoRadar key={c.titulo} item={c} />)}</ul>
            </Card>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {mercados.filter(({ m, itens }) => itens.length || (categoria === 'todas' && m.pendente)).map(({ m, itens }) => <CartaoDoMercado key={m.id} m={m} itens={itens} />)}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">{d.aviso}</p>
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Analise de item                                                     */
/* ------------------------------------------------------------------ */

const paraRadar = (lista, sinal) => (lista || []).map((p) => ({ titulo: p.titulo, link: p.link, foto: p.foto, preco: p.preco, moeda: 'BRL', sinal: sinal(p) }));

function Numero({ rotulo, valor, nota }) {
  return (
    <div className="min-w-0 border-l pl-3">
      <div className="font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">{rotulo}</div>
      <div className="text-lg font-semibold tabular-nums">{valor || '—'}</div>
      {nota && <div className="text-xs text-muted-foreground">{nota}</div>}
    </div>
  );
}

function PedirAnalise({ aoPedir, valorInicial }) {
  const [texto, setTexto] = useState(valorInicial || '');
  const [estado, setEstado] = useState(null);
  const enviar = (e) => {
    e.preventDefault();
    const v = texto.trim();
    const link = /^https?:\/\//i.test(v) ? v : '';
    criarPedido({ tipo: 'analise-item', alvo: link, texto: link ? '' : v }).then(() => { setTexto(''); setEstado('ok'); aoPedir(); }, (err) => setEstado(err.message));
  };
  return (
    <form onSubmit={enviar} className="flex flex-wrap gap-2">
      <input value={texto} onChange={(e) => setTexto(e.target.value)} required maxLength={1000}
        placeholder="Link do Mercado Livre ou nome do produto (ex.: garrafa térmica inox 1 litro)"
        className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/40" />
      <Botao type="submit"><Bot className="size-4" />Pedir análise ao Claude</Botao>
      {estado && <span className="w-full text-xs text-muted-foreground">{estado === 'ok' ? (comSupabase ? 'Pedido enviado. O computador da equipe o coloca na fila do Claude em até 3 minutos; a análise aparece aqui quando ficar pronta.' : 'Pedido na fila do Claude. A análise aparece aqui quando ele terminar.') : estado}</span>}
    </form>
  );
}

const TOM_DA_RECOMENDACAO = { priorizar: 'ok', avaliar: 'primario', testar: 'primario', aguardar: 'alerta', 'nao-priorizar': 'erro' };

// Briefing de uma pagina: premissas ajustaveis, copiar texto e imprimir (PDF).
function Briefing({ a, aoFechar }) {
  const [comissao, setComissao] = useState(Math.round(PREMISSAS_PADRAO.comissao * 1000) / 10);
  const [frete, setFrete] = useState(PREMISSAS_PADRAO.frete);
  const precoInicial = (a.item && typeof a.item.preco === 'number' ? a.item.preco : (a.resumo || {}).preco_ml_mediano) || 0;
  const [preco, setPreco] = useState(Math.round(precoInicial * 100) / 100);
  const [copiado, setCopiado] = useState(false);
  const b = montarBriefing(a, { comissao: (Number(comissao) || 0) / 100, frete: Number(frete) || 0 }, Number(preco) || undefined);
  useEffect(() => {
    const tecla = (e) => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', tecla);
    document.body.classList.add('imprimindo-briefing');
    return () => { window.removeEventListener('keydown', tecla); document.body.classList.remove('imprimindo-briefing'); };
  }, [aoFechar]);
  const copiar = () => navigator.clipboard.writeText(b.texto).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); });
  const campo = 'h-8 w-24 rounded-md border bg-background px-2 text-sm tabular-nums outline-none focus:ring-2 focus:ring-primary/40';
  return createPortal(
    <div className="janela-briefing fixed inset-0 z-50 grid place-items-center bg-black/45 p-4 print:static print:block print:bg-transparent print:p-0" onClick={aoFechar}>
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-briefing" onClick={(e) => e.stopPropagation()}
        className="briefing max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg border bg-card p-6 print:max-h-none print:overflow-visible print:border-0 print:p-0">
        <div className="mb-4 flex flex-wrap items-start gap-3">
          <div className="mr-auto min-w-0">
            <div className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">Briefing do produto</div>
            <h2 id="titulo-briefing" className="text-lg font-semibold">{(a.item && a.item.titulo) || 'Produto'}</h2>
            <p className="text-xs text-muted-foreground">Gerado em {new Date().toLocaleDateString('pt-BR')} · vendas e faturamento são estimativas do JoomPulse</p>
          </div>
          <div className="flex gap-2 print:hidden">
            <Botao pequeno onClick={copiar}>{copiado ? 'Copiado' : 'Copiar texto'}</Botao>
            <Botao pequeno onClick={() => window.print()}>Imprimir / PDF</Botao>
            <button onClick={aoFechar} aria-label="Fechar" className="grid size-8 place-items-center rounded-md border text-muted-foreground hover:bg-muted">✕</button>
          </div>
        </div>
        <div className="mb-5 flex flex-wrap items-end gap-4 rounded-md bg-muted p-3 text-sm print:hidden">
          <label className="grid gap-1"><span className="text-xs text-muted-foreground">Preço de venda (R$)</span><input type="number" step="0.01" min="0" value={preco} onChange={(e) => setPreco(e.target.value)} className={campo} /></label>
          <label className="grid gap-1"><span className="text-xs text-muted-foreground">Comissão do ML (%)</span><input type="number" step="0.5" min="0" max="50" value={comissao} onChange={(e) => setComissao(e.target.value)} className={campo} /></label>
          <label className="grid gap-1"><span className="text-xs text-muted-foreground">Frete por unidade (R$)</span><input type="number" step="0.5" min="0" value={frete} onChange={(e) => setFrete(e.target.value)} className={campo} /></label>
          <span className="text-xs text-muted-foreground">Ajuste as premissas; a conta e a recomendação mudam na hora.</span>
        </div>
        <div className="mb-5 flex items-start gap-3 rounded-md border p-3">
          <Selo tom={TOM_DA_RECOMENDACAO[b.recomendacao.nivel] || 'neutro'}>{b.recomendacao.nivel.replace('-', ' ')}</Selo>
          <p className="text-sm">{b.recomendacao.texto}</p>
        </div>
        <div className="grid gap-4 text-sm">
          {b.secoes.filter((sec) => sec.titulo !== 'Recomendação').map((sec) => (
            <section key={sec.titulo}>
              <h3 className="mb-1 font-mono text-[11px] tracking-[0.12em] text-muted-foreground uppercase">{sec.titulo}</h3>
              <ul className="grid gap-0.5">{sec.linhas.map((l, i) => <li key={i} className="break-words">{l}</li>)}</ul>
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Analise({ a }) {
  const r = a.resumo || {};
  const p = a.partes || {};
  const temDados = Object.keys(p).length > 0;
  const [briefing, setBriefing] = useState(false);
  const fecharBriefing = useCallback(() => setBriefing(false), []);
  return (
    <Card>
      {briefing && <Briefing a={a} aoFechar={fecharBriefing} />}
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div className="mr-auto min-w-0">
          <h2 className="text-base font-semibold">{a.item && a.item.titulo ? a.item.titulo : 'Item sem nome'}</h2>
          <p className="text-xs text-muted-foreground">
            {a.item && a.item.link && linkSeguro(a.item.link) ? <a className="underline-offset-2 hover:text-primary hover:underline" href={a.item.link} target="_blank" rel="noopener noreferrer">anúncio original</a> : null}
            {a.atualizado_em ? ` · atualizada em ${hora(a.atualizado_em)}` : ''}
          </p>
        </div>
        {!temDados && <Selo tom="alerta">aguardando pesquisa</Selo>}
        {temDados && <Botao pequeno onClick={() => setBriefing(true)}><FileSpreadsheet className="size-4" />Briefing</Botao>}
      </div>
      {temDados && (
        <>
          {(r.item_classificacao || r.nicho_classificacao) && (
            <div className="mb-5 rounded-md border p-4">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h3 className="mr-auto text-sm font-semibold">Vendas no Brasil (Mercado Livre)</h3>
                {r.item_classificacao && <Selo tom={r.item_classificacao.tom}>{r.item_classificacao.rotulo}</Selo>}
              </div>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Numero rotulo="Este produto" valor={r.item_vendas_mes !== undefined ? `${inteiro(r.item_vendas_mes)}/mês` : ''}
                  nota={r.item_referencia ? `mesmo produto no catálogo · ${r.item_referencia.vendedores || '?'} vendedores` : 'sem dado do anúncio'} />
                <Numero rotulo="Média da categoria" valor={r.media_por_produto_categoria !== undefined ? `${inteiro(r.media_por_produto_categoria)}/mês` : ''}
                  nota={r.categoria ? `por produto que vendeu · ${r.categoria.titulo}` : ''} />
                <Numero rotulo="Categoria inteira" valor={r.categoria ? `${inteiro(r.categoria.pedidos_mes)} pedidos` : ''}
                  nota={r.categoria ? `${r.categoria.mes} · ticket ${reais(r.categoria.ticket_medio)}` : ''} />
                <Numero rotulo="Nicho (parecidos)" valor={r.nicho_classificacao ? r.nicho_classificacao.rotulo.replace('vendendo ', '') : ''}
                  nota={r.categoria ? `concorrência ${({ low: 'baixa', medium: 'média', high: 'alta' })[r.categoria.concorrencia] || '?'} · oportunidade ${({ low: 'baixa', medium: 'média', high: 'alta' })[r.categoria.oportunidade] || '?'}` : ''} />
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Régua: vendas/mês do produto contra a média da categoria. Muito bem = 2× a média ou mais; bem = acima da média; pouco = de 25% a 100%; fraco = menos de 25%.
                Estimativas do JoomPulse (no produto, média mensal da vida do anúncio); comparação, não previsão.
              </p>
            </div>
          )}
          <div className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Numero rotulo="Preço no ML" valor={r.preco_ml_mediano !== undefined ? reais(r.preco_ml_mediano) : ''} nota={r.preco_ml_min !== undefined ? `de ${reais(r.preco_ml_min)} a ${reais(r.preco_ml_max)}` : ''} />
            <Numero rotulo="Vendas ML/mês" valor={inteiro(r.vendas_ml_somadas)} nota={`${r.parecidos_ml} parecidos · média, estimativa`} />
            <Numero rotulo="Vendedores" valor={inteiro(r.vendedores_mediana)} nota="mediana por produto" />
            <Numero rotulo="Vendas Shopee" valor={inteiro(r.vendas_shopee_somadas)} nota={`${r.parecidos_shopee} parecidos · 30 dias, estimativa`} />
            <Numero rotulo="Custo na China" valor={r.menor_custo_china !== undefined ? reais(r.menor_custo_china) : ''} nota={r.menor_custo_semelhanca !== undefined ? `${r.menor_custo_e_do_item ? 'deste produto' : 'menor entre os achados'} · mín. ${inteiro(r.menor_custo_pedido_minimo)} un. · semelhança ${r.menor_custo_semelhanca.toFixed(2)}` : `${r.fornecedores_china} fornecedores`} />
            <Numero rotulo="Buscas em alta" valor={inteiro(((p.buscas && p.buscas.itens) || []).length)} nota="na categoria" />
          </div>
          <div className="grid grid-cols-1 gap-4 2xl:grid-cols-3">
            {p.ml && <CartaoDoMercado m={{ mercado: 'Parecidos no Mercado Livre', fonte: 'JoomPulse', aviso: 'Vendas/mês: média da vida do produto, estimativa.' }}
              itens={paraRadar(p.ml.itens, (x) => [`${inteiro(x.vendas_mes)} vendas/mês`, x.classificacao ? x.classificacao.rotulo : '', x.vendedores ? `${x.vendedores} vendedores` : '', x.marca ? `marca ${x.marca}` : ''].filter(Boolean).join(' · '))} />}
            {p.shopee && <CartaoDoMercado m={{ mercado: 'Parecidos na Shopee', fonte: 'JoomPulse', aviso: 'Vendas em 30 dias pelo contador arredondado da Shopee, estimativa.' }}
              itens={paraRadar(p.shopee.itens, (x) => [`${inteiro(x.vendas_mes)} vendas em 30 dias`, x.internacional ? 'loja internacional' : ''].filter(Boolean).join(' · '))} />}
            {p.china && <CartaoDoMercado m={{ mercado: 'Fornecedores na China', fonte: 'JoomPro', aviso: 'Custo posto no Brasil, menor faixa de quantidade. O par é automático: confira se é o mesmo produto.' }}
              itens={paraRadar(p.china.itens, (x) => [`semelhança ${typeof x.semelhanca === 'number' ? x.semelhanca.toFixed(2) : '?'}`, x.pedido_minimo ? `mín. ${inteiro(x.pedido_minimo)} un.` : '', typeof x.preco_ml === 'number' ? `ML ${reais(x.preco_ml)}` : ''].filter(Boolean).join(' · '))} />}
          </div>
          {p.buscas && p.buscas.itens.length > 0 && (
            <div className="mt-4">
              <div className="mb-1.5 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">O que se busca na categoria</div>
              <div className="flex flex-wrap gap-1.5">{p.buscas.itens.slice(0, 20).map((b) => <span key={b.termo} className="rounded-sm border px-2 py-0.5 text-xs">{b.termo}</span>)}</div>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

const SITUACAO_NO_SITE = { pendente: ['neutro', 'enviado'], 'na fila': ['primario', 'na fila do Claude'], concluido: ['ok', 'concluído'], falhou: ['erro', 'falhou'] };

function PedidosDoSite() {
  const { dados: d, erro } = useDados(carregarPedidosDoSite, 30000);
  if (erro) return <Card className="mb-4"><p className="text-sm text-muted-foreground">Pedidos pelo site ainda não ativados (falta rodar supabase/pedidos.sql no Supabase).</p></Card>;
  if (!d || !d.pedidos.length) return null;
  return (
    <Card className="mb-4 p-4">
      <h2 className="mb-2 text-sm font-semibold">Pedidos feitos pelo site</h2>
      <ul className="divide-y">
        {d.pedidos.map((p) => {
          const [tom, rotulo] = SITUACAO_NO_SITE[p.situacao] || ['neutro', p.situacao];
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate" title={p.alvo || p.texto}>{p.texto || p.alvo}</span>
              <span className="text-xs text-muted-foreground">{hora(p.criado_em)}</span>
              <Selo tom={tom}>{rotulo}</Selo>
              {p.resultado && <span className="w-full text-xs text-muted-foreground">{p.resultado}</span>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function AnaliseDeItem() {
  const { dados: d, erro, carregando, recarregar } = useDados(carregarAnalises, 30000);
  return (
    <>
      <Card className="mb-4">
        <CardTitulo titulo="Pesquisar um item" descricao="Cole o link de um anúncio do Mercado Livre ou escreva o nome do produto. O Claude busca os parecidos no Mercado Livre e na Shopee, fornecedores na China e o que se procura na categoria (5 consultas do JoomPulse) e classifica se o produto está vendendo bem contra a média da categoria." />
        <PedirAnalise aoPedir={recarregar} />
      </Card>
      {comSupabase && <PedidosDoSite />}
      <Estado erro={erro} carregando={carregando} dados={d} />
      {d && !d.analises.length && <Card><p className="text-sm text-muted-foreground">Nenhuma análise ainda.</p></Card>}
      <div className="grid gap-4">{d && d.analises.map((a) => <Analise key={a.id} a={a} />)}</div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Busca em todas as fontes                                            */
/* ------------------------------------------------------------------ */

async function carregarTudoParaBusca() {
  const [maisVendidos, produtos, radar] = await Promise.allSettled([carregarMaisVendidos(), carregarProdutos(), carregarRadar()]);
  const v = (r) => (r.status === 'fulfilled' ? r.value : null);
  return juntarFontes({ maisVendidos: v(maisVendidos), produtos: v(produtos), radar: v(radar) });
}

function BuscaGlobal({ busca }) {
  const { dados: lista, erro, carregando } = useDados(carregarTudoParaBusca, 0);
  const [fonte, setFonte] = useState('todas');
  const grupos = lista && busca.trim() ? agruparResultados(lista, busca) : [];
  const total = grupos.reduce((n, g) => n + g.itens.length, 0);
  const mostrar = grupos.filter((g) => fonte === 'todas' || g.fonte === fonte);
  return (
    <>
      <Estado erro={erro} carregando={carregando} dados={lista} />
      {lista && !busca.trim() && <Card><p className="text-sm text-muted-foreground">Digite o nome de um produto na busca do topo.</p></Card>}
      {lista && busca.trim() && (
        <>
          <p className="mb-3 text-sm break-all text-muted-foreground"><span className="font-medium text-foreground">{total}</span> resultados para {idsDoTexto(busca).size ? <>o anúncio <span className="font-mono">{[...idsDoTexto(busca)].join(', ')}</span></> : <>“{busca}”</>} em {grupos.length} fontes.{idsDoTexto(busca).size ? '' : ' Todas as palavras precisam aparecer no nome ou na categoria.'}</p>
          {grupos.length > 1 && (
            <div className="mb-4 flex flex-wrap gap-1.5">
              {[['todas', 'Todas', total]].concat(grupos.map((g) => [g.fonte, g.nome, g.itens.length])).map(([id, nome, n]) => (
                <button key={id} onClick={() => setFonte(id)} aria-pressed={fonte === id}
                  className={`rounded-sm border px-3 py-1 text-xs ${fonte === id ? 'border-primary bg-accent text-primary' : 'text-muted-foreground hover:bg-muted'}`}>{nome} <span className="tabular-nums">({n})</span></button>
              ))}
            </div>
          )}
          {!grupos.length && (idsDoTexto(busca).size
            ? (
              <Card>
                <p className="mb-3 text-sm">Este anúncio (<span className="font-mono">{[...idsDoTexto(busca)].join(', ')}</span>) não está nas listas da ferramenta: elas guardam os mais vendidos de cada marketplace, não todos os anúncios.</p>
                <p className="mb-2 text-sm text-muted-foreground">Peça a análise desse item: o Claude busca os parecidos, a concorrência e os fornecedores na China. Se puder, escreva também o nome do produto: o Mercado Livre não deixa ler o anúncio só pelo link.</p>
                <PedirAnalise aoPedir={() => {}} valorInicial={busca} />
              </Card>
            )
            : <Card><p className="text-sm text-muted-foreground">Nada encontrado. Tente uma palavra só, ou o nome no singular.</p></Card>)}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {mostrar.map((g) => <CartaoDoMercado key={g.fonte} m={{ mercado: g.nome }} itens={g.itens} />)}
          </div>
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Mais vendidos por categoria (todos os marketplaces)                 */
/* ------------------------------------------------------------------ */

const ABAS_MAIS_VENDIDOS = [
  ['ml', 'Mercado Livre'],
  ['ml-internacional', 'ML Compra Internacional'],
  ['shopee', 'Shopee'],
  ['shopee-internacional', 'Shopee internacional'],
  ['joompro', 'China · fornecedores'],
];

function Chips({ opcoes, valor, aoMudar, rotulo }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={rotulo}>
      <span className="mr-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">{rotulo}</span>
      {opcoes.map(([id, texto, n]) => (
        <button key={id} onClick={() => aoMudar(id)} aria-pressed={valor === id}
          className={`rounded-sm border px-3 py-1 text-xs font-medium ${valor === id ? 'border-primary bg-accent text-primary' : 'text-muted-foreground hover:bg-muted'}`}>
          {texto}{typeof n === 'number' ? <span className="tabular-nums"> ({n})</span> : null}
        </button>
      ))}
    </div>
  );
}

function ItemMaisVendido({ p, posicao, tipo }) {
  const sinais = [
    typeof p.vendas_mes === 'number' ? `${inteiro(p.vendas_mes)} ${tipo === 'joompro' ? 'vendas/mês do equivalente no ML' : (tipo.startsWith('shopee') ? 'vendas em 30 dias' : 'vendas/mês (média)')}` : '',
    typeof p.preco === 'number' ? `${tipo === 'joompro' ? 'custo no Brasil ' : ''}${reais(p.preco)}` : '',
    tipo === 'joompro' && typeof p.preco_ml === 'number' ? `vende a ${reais(p.preco_ml)} no ML` : '',
    tipo === 'joompro' && p.pedido_minimo ? `pedido mínimo ${inteiro(p.pedido_minimo)} un.` : '',
    typeof p.nota === 'number' && p.avaliacoes ? `nota ${p.nota} (${inteiro(p.avaliacoes)})` : '',
  ].filter(Boolean).join(' · ');
  return (
    <li className="flex items-start gap-3 rounded-lg border p-2.5">
      <span className="w-6 shrink-0 pt-0.5 text-right text-xs font-semibold text-muted-foreground tabular-nums">{posicao}º</span>
      <Foto src={p.foto} />
      <div className="min-w-0 text-sm">
        <div className="break-words"><Nome nome={p.titulo} link={p.link} /></div>
        <div className="text-xs text-muted-foreground">{sinais}{p.subcategoria ? ` · ${p.subcategoria}` : ''}</div>
        <div className="mt-1 flex flex-wrap gap-1">
          {p.genero && p.genero !== 'Sem gênero' && <Selo tom="primario">{p.genero}</Selo>}
          {p.origem && p.origem !== 'Não identificada' && <Selo>{p.origem}</Selo>}
          {p.marca && <Selo>marca {p.marca}</Selo>}
          {p.tendencia === 'subindo' && <Selo tom="ok">subindo</Selo>}
          {typeof p.semelhanca === 'number' && <Selo>semelhança {p.semelhanca.toFixed(2)} · conferir o par</Selo>}
          {(p.regulatorio || []).map((r) => <Selo key={r.orgao} tom="alerta">{r.orgao}</Selo>)}
          {p.link_ml && linkSeguro(p.link_ml) && <a className="text-xs underline-offset-2 hover:text-primary hover:underline" href={p.link_ml} target="_blank" rel="noopener noreferrer">ver no ML</a>}
        </div>
      </div>
    </li>
  );
}

// tipoFixo: mostra so um marketplace (telas da Compra Internacional); origemFixa: China ou Estados Unidos.
function MaisVendidos({ tipoFixo, origemFixa }) {
  const { dados: d, erro, carregando } = useDados(carregarMaisVendidos, 0);
  const [aba, setAba] = useState(tipoFixo || 'ml');
  const [genero, setGenero] = useState('todos');
  const [aberta, setAberta] = useState(null);
  const [cat, setCat] = useState('todas');
  const casa = useBusca();
  const mp = d && d.marketplaces && d.marketplaces[tipoFixo || aba];
  const base = mp ? mp.itens.filter((p) => !origemFixa || p.origem === origemFixa).filter((p) => casa(p.titulo, p.categoria, p.subcategoria, p.marca)) : [];
  const contagem = (g) => base.filter((p) => g === 'todos' || p.genero === g).length;
  const nomesDasCategorias = [...new Set(base.map((p) => p.categoria))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const itens = base.filter((p) => genero === 'todos' || p.genero === genero).filter((p) => cat === 'todas' || p.categoria === cat);
  const grupos = [];
  for (const p of itens) {
    let g = grupos.find((x) => x.categoria === p.categoria);
    if (!g) { g = { categoria: p.categoria, itens: [], vendas: 0 }; grupos.push(g); }
    g.itens.push(p);
    g.vendas += p.vendas_mes || 0;
  }
  grupos.sort((a, b) => b.vendas - a.vendas);
  return (
    <>
      <Card className="mb-4">
        <CardTitulo
          titulo={origemFixa ? `Mais vendidos da Compra Internacional · ${origemFixa}` : 'Mais vendidos por categoria'}
          descricao={`${d ? d.aviso : ''}${mp ? ` Leitura de ${hora(mp.consultado_em)}.` : ''}${tipoFixo === 'ml-internacional' ? ' Origem pela loja informada pelo JoomPulse ou pelo cadastro do vendedor (prefixo CN = China, final BRF = EUA).' : ''}${(tipoFixo || aba) === 'joompro' ? ' Fornecedores da China (catálogo JoomPro, fotos do Alibaba/1688) ordenados pelas vendas do produto equivalente no Mercado Livre; o par é automático: confira antes de comprar.' : ''}`}
        />
        {!comSupabase && <div className="mb-3"><PedirAoClaude pedido={{ tipo: 'mais-vendidos' }} rotulo="Pedir atualização ao Claude" /></div>}
        <Estado erro={erro} carregando={carregando} dados={d} />
        {d && !mp && <p className="text-sm text-muted-foreground">Ainda sem leitura deste marketplace. Peça a atualização ao Claude.</p>}
        <div className="grid gap-3">
          {!tipoFixo && d && (
            <Chips rotulo="Marketplace" valor={aba} aoMudar={(v) => { setAba(v); setAberta(null); setCat('todas'); }}
              opcoes={ABAS_MAIS_VENDIDOS.filter(([id]) => d.marketplaces[id]).map(([id, t]) => [id, t, d.marketplaces[id].itens.length])} />
          )}
          {mp && (
            <Chips rotulo="Gênero" valor={genero} aoMudar={setGenero}
              opcoes={[['todos', 'Todos', contagem('todos')]].concat(d.generos.map((g) => [g, g, contagem(g)]))} />
          )}
          {mp && (
            <label className="flex items-center gap-2 text-sm">
              <span className="mr-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Categoria</span>
              <select value={cat} onChange={(e) => { setCat(e.target.value); setAberta(e.target.value === 'todas' ? null : e.target.value); }}
                className="h-9 rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/40">
                <option value="todas">Todas ({nomesDasCategorias.length})</option>
                {nomesDasCategorias.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          )}
        </div>
      </Card>
      {mp && !grupos.length && <Card><p className="text-sm text-muted-foreground">Nenhum produto com esse filtro.</p></Card>}
      <div className="grid gap-3">
        {grupos.map((g) => {
          const abrir = aberta === g.categoria || grupos.length === 1;
          return (
            <Card key={g.categoria}>
              <button className="flex w-full items-center gap-3 text-left" onClick={() => setAberta(abrir ? null : g.categoria)} aria-expanded={abrir}>
                <div className="mr-auto min-w-0">
                  <h2 className="text-base font-semibold">{g.categoria}</h2>
                  <p className="text-xs text-muted-foreground">{g.itens.length} produtos · {inteiro(g.vendas)} vendas somadas (estimativa)</p>
                </div>
                <div className="hidden -space-x-2 sm:flex">{g.itens.slice(0, 4).map((p) => <Foto key={p.id} src={p.foto} />)}</div>
                <span className="text-xs text-primary">{abrir ? 'fechar' : 'ver'}</span>
              </button>
              {abrir && <ul className="mt-3 grid gap-2 lg:grid-cols-2">{g.itens.map((p, i) => <ItemMaisVendido key={p.id} p={p} posicao={i + 1} tipo={tipoFixo || aba} />)}</ul>}
            </Card>
          );
        })}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Importados para o Brasil (China e EUA)                              */
/* ------------------------------------------------------------------ */

const ABAS_IMPORTADOS = [
  ['china', 'China', 'Mercado Livre, Compra Internacional com loja na China'],
  ['eua', 'Estados Unidos', 'Mercado Livre, Compra Internacional com loja nos EUA'],
  ['shopee', 'Shopee', 'Lojas internacionais (cross-border) da Shopee Brasil'],
];

function ListaDeImportados({ titulo, descricao, itens }) {
  if (!itens || !itens.length) return null;
  return (
    <div className="mb-5">
      <div className="mb-2"><h3 className="text-sm font-semibold">{titulo}</h3>{descricao && <p className="text-xs text-muted-foreground">{descricao}</p>}</div>
      <ul className="grid gap-2.5 md:grid-cols-2">
        {itens.map((p) => (
          <li key={p.titulo + (p.link || '')} className="flex items-start gap-3 rounded-lg border p-2.5">
            {p.foto ? <Foto src={p.foto} /> : null}
            <div className="min-w-0 text-sm">
              <div className="break-words">{p.link ? <Nome nome={p.titulo} link={p.link} /> : <span className="font-medium">{p.titulo}</span>}</div>
              <div className="text-xs text-muted-foreground">{[typeof p.preco === 'number' ? dinheiro(p.preco, p.moeda) : '', p.sinal, p.detalhe].filter(Boolean).join(' · ')}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {p.lancamento && <Selo tom="primario">lançamento</Selo>}
                {p.tendencia === 'subindo' && <Selo tom="ok">subindo</Selo>}
                {p.marca && <Selo>marca {p.marca}</Selo>}
                {(p.regulatorio || []).map((r) => <Selo key={r.orgao} tom="alerta">{r.orgao}</Selo>)}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CategoriasImportadas({ categorias, campo }) {
  if (!categorias || !categorias.length) return null;
  const maior = Math.max(...categorias.map((c) => c[campo] || 0), 1);
  return (
    <div className="mb-5">
      <h3 className="mb-2 text-sm font-semibold">Categorias que mais vendem de fora</h3>
      <ul className="grid gap-1.5">
        {categorias.map((c) => (
          <li key={c.categoria} className="grid grid-cols-[minmax(0,180px)_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate">{c.categoria}</span>
            <span className="h-2 rounded-full bg-muted"><span className="block h-2 rounded-full bg-primary" style={{ width: `${Math.max(2, (100 * (c[campo] || 0)) / maior)}%` }} /></span>
            <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">{inteiro(c[campo])} · {c.anuncios} anúncios</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Importados() {
  const { dados: d, erro, carregando } = useDados(carregarInternacional, 0);
  const [aba, setAba] = useState('china');
  const atual = d && d[aba];
  return (
    <>
      <Card className="mb-4">
        <CardTitulo
          titulo="O que o Brasil compra da China e dos EUA"
          descricao={`Produtos vendidos ao Brasil por lojas de fora, no Mercado Livre (Compra Internacional) e na Shopee. Pedidos e vendas são estimativas do JoomPulse, não vendas reais; a lista é ordem de análise, não previsão.${d && d.mercado_livre_em ? ` Mercado Livre lido em ${hora(d.mercado_livre_em)}` : ''}${d && d.shopee_em ? `, Shopee em ${hora(d.shopee_em)}.` : ''}`}
        />
        <Estado erro={erro} carregando={carregando} dados={d} />
        {d && !d.china && <p className="text-sm text-muted-foreground">Ainda sem leitura. Peça a atualização ao Claude.</p>}
        {d && d.nas_duas_lojas && d.nas_duas_lojas.length > 0 && (
          <ListaDeImportados titulo="Vendido de fora no Mercado Livre e na Shopee" descricao="O mesmo tipo de produto nos dois canais: demanda confirmada. O par é feito pelo nome e precisa ser conferido." itens={d.nas_duas_lojas} />
        )}
        {d && d.pendentes && (
          <div className="flex flex-wrap gap-2">{d.pendentes.map((p) => <Selo key={p.id} tom="alerta">{p.nome}: {p.motivo}</Selo>)}</div>
        )}
      </Card>
      {d && d.china && (
        <Card>
          <div className="mb-4 flex flex-wrap gap-1.5" role="tablist">
            {ABAS_IMPORTADOS.map(([id, rotulo]) => (
              <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium ${aba === id ? 'bg-accent text-primary' : 'text-muted-foreground hover:bg-muted'}`}>
                {rotulo} <span className="text-xs tabular-nums">({inteiro(d[id] && d[id].total)})</span>
              </button>
            ))}
          </div>
          <p className="mb-4 text-xs text-muted-foreground">{ABAS_IMPORTADOS.find(([id]) => id === aba)[2]}.</p>
          {atual && (
            <>
              <CategoriasImportadas categorias={atual.categorias} campo={aba === 'shopee' ? 'vendas_30_dias' : 'pedidos_mes'} />
              <ListaDeImportados titulo="Oportunidades para importar" descricao="Sem marca de terceiros e sem órgão regulador no caminho, na ordem de pedidos estimados." itens={atual.oportunidades} />
              <ListaDeImportados titulo="Lançamentos que já vendem" descricao="Anúncios publicados nos últimos 60 dias." itens={atual.lancamentos} />
              <ListaDeImportados titulo="Vendas subindo" itens={atual.subindo} />
              <ListaDeImportados titulo="Referência de demanda (marca de terceiros)" descricao="Mostram o que o público procura; revender marca exige autorização do dono." itens={atual.referencia_de_marca} />
              <ListaDeImportados titulo="Regulados" descricao="Precisam de certificação ou registro (Anvisa, Anatel, Inmetro) antes de importar para revenda." itens={atual.regulados} />
              {!(atual.oportunidades || []).length && <p className="text-sm text-muted-foreground">Sem oportunidades nesta leitura.</p>}
            </>
          )}
        </Card>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Amazon                                                              */
/* ------------------------------------------------------------------ */

function Amazon() {
  const { dados: d, erro, carregando, recarregar } = useDados(carregarAmazon, 0);
  const [situacao, setSituacao] = useState(null);
  const casa = useBusca();
  const atualizar = () => {
    setSituacao('Buscando na Amazon, um produto por segundo. Pode levar um minuto.');
    compararNaAmazon().then((r) => { setSituacao(`${r.com_resultado} de ${r.itens} produtos encontrados na Amazon.`); recarregar(); }, (e) => setSituacao(e.message));
  };
  const c = d && d.comparacao;
  const itens = c ? c.itens.filter((i) => casa(i.produto, i.amazon && i.amazon.titulo)) : [];
  return (
    <Card>
      <CardTitulo
        titulo="Comparação com a Amazon"
        descricao={c
          ? `Busca de ${hora(c.consultado_em)} em ${c.marketplace}, pela Creators API oficial. O par é o primeiro resultado da busca pelo nome: confira se é o mesmo item.`
          : 'Cada produto já cotado no Alibaba é buscado na Amazon pelo nome, para comparar preço e ver a posição no ranking de vendas da Amazon.'}
        acao={!comSupabase && d && d.configurada && <Botao variante="primario" onClick={atualizar}><RefreshCw className="size-4" />Atualizar comparação</Botao>}
      />
      <Estado erro={erro} carregando={carregando} dados={d} />
      {situacao && <p className="mb-3 text-sm text-muted-foreground">{situacao}</p>}
      {d && !d.configurada && !comSupabase && (
        <div className="rounded-md bg-warning-soft p-4 text-sm text-warning">
          <p className="font-semibold">A Amazon ainda não está ligada.</p>
          <p className="mt-1">A integração usa a Creators API oficial, que exige conta no programa de Associados da Amazon e credenciais da API. Com elas em mãos, crie no Windows as variáveis de usuário <code>AMAZON_CREDENTIAL_ID</code>, <code>AMAZON_CREDENTIAL_SECRET</code> e <code>AMAZON_PARTNER_TAG</code> e reinicie o minerador.</p>
        </div>
      )}
      {c && (
        <Tabela colunas={[{ titulo: 'Produto cotado (Mercado Livre)' }, { titulo: 'Na Amazon' }, { titulo: 'Preço', num: true }, { titulo: 'Ranking de vendas', num: true }]}
          vazio={!itens.length && 'Nenhum produto nesta comparação.'}>
          {itens.map((i) => (
            <tr key={i.produto_id}>
              <td className="min-w-56 text-sm"><div className="break-words font-medium">{i.produto}</div><div className="text-xs text-muted-foreground">{i.produto_id}</div></td>
              <td className="min-w-64">
                {i.amazon
                  ? <div className="flex items-center gap-3"><Foto src={i.amazon.foto} /><div className="min-w-0 break-words"><Nome nome={i.amazon.titulo || i.amazon.asin} link={i.amazon.link} /><div className="text-xs text-muted-foreground">{i.amazon.asin}</div></div></div>
                  : <span className="text-sm text-muted-foreground">{i.erro || 'Sem resultado'}</span>}
              </td>
              <td className="text-right whitespace-nowrap tabular-nums">{i.amazon && i.amazon.moeda === 'BRL' ? reais(i.amazon.preco) : (i.amazon && i.amazon.preco ? `${i.amazon.moeda} ${i.amazon.preco}` : '')}</td>
              <td className="text-right tabular-nums">{i.amazon && i.amazon.ranking_de_vendas ? `${inteiro(i.amazon.ranking_de_vendas)}º` : ''}</td>
            </tr>
          ))}
        </Tabela>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Shopee                                                              */
/* ------------------------------------------------------------------ */

function Tendencia({ valor }) {
  if (valor === 'subindo') return <Selo tom="ok"><ArrowUpRight className="size-3" />Subindo</Selo>;
  if (valor === 'caindo') return <Selo tom="erro"><ArrowDownRight className="size-3" />Caindo</Selo>;
  if (valor === 'estavel') return <Selo><Minus className="size-3" />Estável</Selo>;
  return null;
}

function PedirAoClaude({ pedido, rotulo }) {
  const [estado, setEstado] = useState(null);
  // No site hospedado so alguns pedidos sao aceitos (supabase/pedidos.sql).
  if (comSupabase && !['analise-item', 'mais-vendidos', 'livre'].includes(pedido.tipo)) return null;
  const pedir = () => criarPedido(pedido).then(() => setEstado('ok'), (e) => setEstado(e.message));
  if (estado === 'ok') return <Selo tom="primario"><Bot className="size-3" />Pedido na fila do Claude</Selo>;
  return <Botao pequeno onClick={pedir} title={estado || ''}><Bot className="size-4" />{rotulo}</Botao>;
}

function Shopee() {
  const [semMarca, setSemMarca] = useState(true);
  const { dados: d, erro, carregando } = useDados(carregarShopee, 60000);
  const casa = useBusca();
  const itens = d ? d.itens.filter((p) => (!semMarca || !p.tem_marca) && casa(p.nome, p.categoria, p.loja)) : [];
  return (
    <Card>
      <CardTitulo
        titulo="Mais vendidos na Shopee Brasil"
        descricao={d && d.consultado_em
          ? `Leitura de ${hora(d.consultado_em)}, pelo JoomPulse. Vendas e faturamento são estimativas do JoomPulse a partir do contador público arredondado da Shopee; não são vendas reais.`
          : (comSupabase
            ? 'Ainda não há leitura da Shopee publicada. Ela aparece aqui quando o minerador enviar os dados.'
            : 'Ainda sem leitura. Os dados vêm do JoomPulse, que só o Claude alcança: peça a atualização.')}
        acao={<div className="flex flex-wrap items-center gap-2"><Alternador opcoes={[[true, 'Sem marca'], [false, 'Todos']]} valor={semMarca} aoMudar={setSemMarca} /><PedirAoClaude pedido={{ tipo: 'shopee' }} rotulo="Pedir atualização" /></div>}
      />
      <Estado erro={erro} carregando={carregando} dados={d} />
      {d && (
        <Tabela
          colunas={[{ titulo: 'Produto' }, { titulo: 'Preço', num: true }, { titulo: 'Vendas est. 30 dias', num: true }, { titulo: 'Faturamento est.', num: true }, { titulo: 'Tendência' }, { titulo: 'Avaliações', num: true }, { titulo: 'Loja' }]}
          vazio={!itens.length && 'Nenhum produto nesta leitura.'}
        >
          {itens.map((p) => (
            <tr key={p.id}>
              <td className="min-w-64"><div className="flex items-center gap-3"><Foto src={p.foto} /><div className="min-w-0"><div className="break-words"><Nome nome={p.nome} link={p.link} /></div><div className="text-xs text-muted-foreground">{[p.categoria, p.marca].filter(Boolean).join(' · ')}</div></div></div></td>
              <td className="text-right whitespace-nowrap tabular-nums">{reais(p.preco)}</td>
              <td className="text-right tabular-nums">{inteiro(p.vendas_30_dias)}</td>
              <td className="text-right whitespace-nowrap tabular-nums">{reais(p.faturamento_30_dias)}</td>
              <td><Tendencia valor={p.tendencia} /></td>
              <td className="text-right tabular-nums">{inteiro(p.avaliacoes)}{p.nota ? <span className="text-muted-foreground"> · {p.nota}</span> : null}</td>
              <td className="text-xs text-muted-foreground">{p.local_da_loja}</td>
            </tr>
          ))}
        </Tabela>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Cotacoes (Accio + Alibaba)                                          */
/* ------------------------------------------------------------------ */

function Lado({ rotulo, foto, nome, link, linhas }) {
  return (
    <div className="flex min-w-0 gap-3">
      <Foto src={foto} />
      <div className="min-w-0 text-sm">
        <div className="text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">{rotulo}</div>
        <div className="break-words"><Nome nome={nome} link={link} /></div>
        {linhas.filter(Boolean).map((t) => <p key={t} className="text-xs break-words text-muted-foreground">{t}</p>)}
      </div>
    </div>
  );
}

function Cotacao({ pacote }) {
  const carregar = useCallback(() => carregarPacote(pacote.id), [pacote.id]);
  const { dados: d, erro, carregando } = useDados(carregar, 0);
  return (
    <Card className="mt-4">
      <CardTitulo titulo={`Cotação · ${pacote.categoria}`} descricao="Preço do Alibaba é o do anúncio, em dólares: não é cotação FOB e não inclui frete nem impostos." />
      <Estado erro={erro} carregando={carregando} dados={d} />
      {d && d.erro && <Aviso>{d.erro}</Aviso>}
      {d && d.linhas && (
        <div className="grid gap-2">
          {d.linhas.map((x) => {
            const c = x.candidato;
            return (
              <div key={x.produto.id} className="grid gap-3 rounded-md border p-3 md:grid-cols-2">
                <Lado rotulo="Mercado Livre" foto={x.produto.foto} nome={x.produto.nome} link={x.produto.link} linhas={[reais(x.produto.menor_preco), x.produto.id]} />
                {c
                  ? <Lado rotulo="Alibaba" foto={c.foto} nome={c.titulo} link={c.link} linhas={[c.fornecedor, [c.preco, c.moq ? `MOQ ${c.moq}` : '', c.local].filter(Boolean).join(' · '), `${c.aderencia ? `Aderência ${c.aderencia} · ` : ''}${x.cruzamento === 'codigo' ? 'cruzado pelo código' : 'cruzado por semelhança; conferir'}`]} />
                  : <Lado rotulo="Alibaba" nome="Sem candidato" linhas={[]} />}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function Cotacoes() {
  const { dados: d, erro, carregando } = useDados(carregarPacotes, 30000);
  const [aberto, setAberto] = useState(null);
  const [aviso, setAviso] = useState('');
  const planilhas = (p) => {
    setAviso('Gerando as planilhas.');
    gerarPlanilhas(p.id).then((r) => setAviso(`Planilhas gravadas: ${r.mercado_livre} e ${r.alibaba}`), (e) => setAviso(e.message));
  };
  return (
    <>
      <Card>
        <CardTitulo titulo="Pacotes e cotações" descricao="Cada mineração do Mercado Livre gera um pacote com os produtos aptos. O Accio Work cota esses produtos no Alibaba; o pedido é levado ao Accio pelo Claude." />
        <Estado erro={erro} carregando={carregando} dados={d} />
        {d && (
          <Tabela colunas={[{ titulo: 'Minerado em' }, { titulo: 'Categoria' }, { titulo: 'Produtos', num: true }, { titulo: 'Cotação no Alibaba' }, { titulo: 'Ações' }]} vazio={!d.pacotes.length && (comSupabase ? 'Nenhuma cotação publicada ainda. Elas aparecem aqui quando o minerador enviar os dados.' : 'Nenhum pacote gravado ainda.')}>
            {d.pacotes.map((p) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap">{hora(p.minerado_em)}</td>
                <td>{p.categoria}</td>
                <td className="text-right tabular-nums">{p.produtos}</td>
                <td>{p.sourcing ? <Selo tom="ok"><CheckCircle2 className="size-3" />{p.sourcing.candidatos} candidatos</Selo> : <Selo tom="alerta">Aguardando</Selo>}</td>
                <td>
                  <div className="flex flex-wrap gap-2">
                    {p.sourcing
                      ? <><Botao pequeno onClick={() => setAberto(p)}>Ver cotação</Botao>{!comSupabase && <Botao pequeno onClick={() => planilhas(p)}><FileSpreadsheet className="size-4" />Gerar planilhas</Botao>}</>
                      : <PedirAoClaude pedido={{ tipo: 'cotacao', alvo: p.id }} rotulo="Pedir cotação" />}
                  </div>
                </td>
              </tr>
            ))}
          </Tabela>
        )}
        {aviso && <p className="mt-3 text-xs break-words text-muted-foreground">{aviso}</p>}
      </Card>
      {aberto && <Cotacao key={aberto.id} pacote={aberto} />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Alibaba                                                             */
/* ------------------------------------------------------------------ */

const dolares = (v) => (typeof v === 'number' ? v.toLocaleString('pt-BR', { style: 'currency', currency: 'USD' }) : '');

function Alibaba() {
  const { dados: cotacoes, erro, carregando } = useDados(carregarCotacoesCompletas, 60000);
  const casa = useBusca();
  const { dados: cambio } = useDados(carregarCambio, 0);
  const dolar = cambio && cambio.venda > 0 ? cambio.venda : null;
  const linhas = (cotacoes || []).flatMap((c) => c.linhas.filter((l) => l.candidato).map((l) => ({ ...l, categoria: c.categoria })))
    .filter((l) => casa(l.candidato.titulo, l.candidato.fornecedor, l.produto.nome, l.produto.id));
  return (
    <Card>
      <CardTitulo
        titulo="Fornecedores cotados no Alibaba"
        descricao={`Um candidato por produto do Mercado Livre, levantado pelo Accio Work. Preço e MOQ são os do anúncio, em dólares: não é cotação FOB e não inclui frete nem impostos.${dolar ? ` Conversão para reais pelo PTAX do Banco Central: R$ ${dolar.toFixed(4).replace('.', ',')} em ${cambio.cotado_em}.` : ''}`}
      />
      <Estado erro={erro} carregando={carregando} dados={cotacoes} />
      {cotacoes && (
        <Tabela
          colunas={[{ titulo: 'Anúncio no Alibaba' }, { titulo: 'Fornecedor' }, { titulo: 'Preço mín.', num: true }, { titulo: 'Preço máx.', num: true }, { titulo: 'Mín. em R$ (PTAX)', num: true }, { titulo: 'MOQ' }, { titulo: 'Aderência', num: true }, { titulo: 'Produto no Mercado Livre' }]}
          vazio={!linhas.length && (comSupabase ? 'Nenhuma cotação publicada ainda. Elas aparecem aqui quando o minerador enviar os dados.' : 'Nenhum produto cotado ainda. Peça uma cotação na tela Cotações.')}
        >
          {linhas.map((l) => {
            const c = l.candidato;
            const faixa = faixaDePreco(c.preco);
            return (
              <tr key={`${l.produto.id}-${c.link || c.titulo}`}>
                <td className="min-w-64"><div className="flex items-center gap-3"><Foto src={c.foto} /><div className="min-w-0"><div className="break-words"><Nome nome={c.titulo} link={c.link} /></div><div className="text-xs text-muted-foreground">{c.local}</div></div></div></td>
                <td className="text-sm break-words">{c.fornecedor}</td>
                <td className="text-right whitespace-nowrap tabular-nums">{dolares(faixa.min)}</td>
                <td className="text-right whitespace-nowrap tabular-nums">{dolares(faixa.max)}</td>
                <td className="text-right whitespace-nowrap tabular-nums">{dolar && typeof faixa.min === 'number' ? reais(faixa.min * dolar) : ''}</td>
                <td className="whitespace-nowrap">{c.moq}</td>
                <td className="text-right tabular-nums">{c.aderencia}</td>
                <td className="min-w-56 text-sm">
                  <div className="break-words"><Nome nome={l.produto.nome} link={l.produto.link} /></div>
                  <div className="text-xs text-muted-foreground">{[reais(l.produto.menor_preco), l.produto.id, l.cruzamento === 'codigo' ? '' : 'cruzado por semelhança; conferir'].filter(Boolean).join(' · ')}</div>
                </td>
              </tr>
            );
          })}
        </Tabela>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Razao                                                               */
/* ------------------------------------------------------------------ */

// Junta as tres fontes; uma que falhe nao impede as outras de sair na planilha.
async function carregarTudoParaORazao() {
  const [produtos, shopee, cotacoes, cambio, amazon, joompro] = await Promise.allSettled([carregarProdutos(), carregarShopee(), carregarCotacoesCompletas(), carregarCambio(), carregarAmazon(), carregarJoompro()]);
  const falhas = [];
  if (produtos.status === 'rejected') falhas.push('Mercado Livre');
  if (shopee.status === 'rejected') falhas.push('Shopee');
  if (cotacoes.status === 'rejected') falhas.push('cotações do Alibaba');
  return {
    produtos: produtos.status === 'fulfilled' ? produtos.value.itens : [],
    shopee: shopee.status === 'fulfilled' ? shopee.value.itens : [],
    relacionados: shopee.status === 'fulfilled' ? (shopee.value.relacionados || []) : [],
    cotacoes: cotacoes.status === 'fulfilled' ? cotacoes.value : [],
    cambio: cambio.status === 'fulfilled' && cambio.value && cambio.value.venda > 0 ? cambio.value : null,
    amazon: amazon.status === 'fulfilled' ? amazon.value.comparacao : null,
    joompro: joompro.status === 'fulfilled' ? joompro.value : null,
    falhas,
  };
}

function Razao() {
  const { dados: d, erro, carregando } = useDados(carregarTudoParaORazao, 0);
  const [tipo, setTipo] = useState('composto');
  const [situacao, setSituacao] = useState(null);
  const linhasDeCotacao = d ? d.cotacoes.reduce((t, c) => t + c.linhas.length, 0) : 0;
  const quantas = d ? { composto: linhasDeCotacao, 'mercado-livre': d.produtos.length, shopee: d.shopee.length, alibaba: linhasDeCotacao } : {};

  const baixar = async () => {
    setSituacao('Gerando a planilha.');
    try {
      const razao = montarRazao(tipo, d);
      await baixarPlanilha(razao);
      setSituacao(`Planilha gerada: ${razao.arquivo} (${razao.linhas} linhas na primeira aba).`);
    } catch (e) {
      setSituacao(`Não consegui gerar a planilha: ${e.message}`);
    }
  };

  return (
    <Card>
      <CardTitulo titulo="Tirar o razão em Excel" descricao="A planilha sai com os dados que o site tem agora, nos moldes das planilhas de cotação. Escolha o formato e baixe." />
      <Estado erro={erro} carregando={carregando} dados={d} />
      {d && d.falhas.length > 0 && <Aviso>Não consegui ler: {d.falhas.join(', ')}. O razão sai sem essa parte.</Aviso>}
      {d && (
        <>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3" role="radiogroup" aria-label="Formato do razão">
            {TIPOS_DE_RAZAO.map(([id, rotulo, descricao]) => (
              <button key={id} role="radio" aria-checked={tipo === id} onClick={() => setTipo(id)}
                className={`rounded-lg border p-4 text-left transition ${tipo === id ? 'border-primary bg-accent' : 'bg-card hover:bg-muted'}`}>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">{rotulo}</span>
                  <Selo tom={quantas[id] ? 'primario' : 'neutro'} className="ml-auto">{quantas[id]} linhas</Selo>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{descricao}</p>
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Botao variante="primario" onClick={baixar} disabled={!quantas[tipo]}><Download className="size-4" />Baixar planilha (.xlsx)</Botao>
            {!quantas[tipo] && <span className="text-sm text-muted-foreground">Ainda não há dados para este formato.</span>}
            {situacao && <span className="text-sm break-words text-muted-foreground">{situacao}</span>}
          </div>
          <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>O composto abre em um painel com premissas editáveis (dólar, custos adicionais e comissão): custo, margem e investimento são fórmulas e recalculam quando você muda as premissas.</li>
            <li>Cada produto tem uma coluna Decisão com lista (Cotar, Aguardar, Descartar), e o painel soma o investimento dos marcados como Cotar.</li>
            <li>A Shopee entra por semelhança de nome, para conferir.</li>
            <li>Preço do Alibaba é o do anúncio, em dólares: não é cotação FOB. {d.cambio ? `A coluna em reais usa o PTAX de ${d.cambio.cotado_em} (R$ ${d.cambio.venda.toFixed(4).replace('.', ',')}).` : 'Sem cotação do dólar agora, a coluna em reais sai vazia.'}</li>
            <li>A planilha baixada pelo site não embute fotos; ela traz o link de cada foto.</li>
          </ul>
        </>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Pedidos ao Claude                                                   */
/* ------------------------------------------------------------------ */

const SITUACAO_DO_PEDIDO = { pendente: ['alerta', 'Pendente'], concluido: ['ok', 'Concluído'], falhou: ['erro', 'Falhou'] };

function Pedidos() {
  const { dados: d, erro, carregando, recarregar } = useDados(carregarPedidos, 10000);
  const [texto, setTexto] = useState('');
  const [falha, setFalha] = useState(null);
  const enviar = (ev) => {
    ev.preventDefault();
    criarPedido({ tipo: 'livre', texto }).then(() => { setTexto(''); setFalha(null); recarregar(); }, (e) => setFalha(e.message));
  };
  return (
    <Card>
      <CardTitulo titulo="Pedidos ao Claude" descricao="O que só o Claude alcança (JoomPulse e o Accio) entra nesta fila. O Claude executa os pendentes quando você abre o Claude Code e pede para atender a fila." />
      <form className="mb-4 flex flex-wrap gap-2" onSubmit={enviar}>
        <input className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/40" placeholder="Ex.: cote no Alibaba 5 fornecedores de garrafa térmica 1 litro sem marca" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} required />
        <Botao variante="primario"><Bot className="size-4" />Enviar pedido</Botao>
      </form>
      {falha && <Aviso>{falha}</Aviso>}
      <Estado erro={erro} carregando={carregando} dados={d} />
      {d && (
        <Tabela colunas={[{ titulo: 'Criado' }, { titulo: 'Pedido' }, { titulo: 'Situação' }, { titulo: 'Resultado' }]} vazio={!d.pedidos.length && 'Nenhum pedido ainda.'}>
          {d.pedidos.map((p) => (
            <tr key={p.id}>
              <td className="whitespace-nowrap">{hora(p.criado_em)}</td>
              <td><div className="font-medium">{d.tipos[p.tipo] || p.tipo}</div><div className="text-xs break-words text-muted-foreground">{[p.alvo, p.texto].filter(Boolean).join(' · ')}</div></td>
              <td><Selo tom={SITUACAO_DO_PEDIDO[p.situacao][0]}>{SITUACAO_DO_PEDIDO[p.situacao][1]}</Selo></td>
              <td className="text-xs break-words text-muted-foreground">{p.resultado || ''}</td>
            </tr>
          ))}
        </Tabela>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Atendimento (Suportify)                                             */
/* ------------------------------------------------------------------ */

function Copiavel({ titulo, texto, linhas = 3 }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = () => navigator.clipboard.writeText(texto).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 1500); });
  return (
    <div className="rounded-md border p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="mr-auto text-sm font-semibold">{titulo}</span>
        <Botao pequeno onClick={copiar}>{copiado ? 'Copiado' : 'Copiar'}</Botao>
      </div>
      <textarea readOnly rows={linhas} value={texto} className="w-full resize-y rounded-md border bg-background p-2 font-mono text-xs" aria-label={titulo} />
    </div>
  );
}

function Atendimento() {
  const { dados: d, erro, carregando } = useDados(carregarSuportify, 0);
  const baixar = () => {
    const url = URL.createObjectURL(new Blob([d.texto], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'base-de-conhecimento-conecta.txt';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Card>
      <CardTitulo
        titulo="Agente de atendimento no WhatsApp (Suportify)"
        descricao="O Suportify atende no WhatsApp quem clica em Cotar importação. Aqui fica o material para criar e manter esse agente: os textos de cada etapa e a base de conhecimento, gerada com os produtos de hoje."
        acao={d && <Botao variante="primario" onClick={baixar}><Download className="size-4" />Baixar base (.txt)</Botao>}
      />
      <Estado erro={erro} carregando={carregando} dados={d} />
      {d && (
        <div className="grid gap-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>No Suportify, em Meus agentes, crie um agente e cole o nome e a descrição abaixo na etapa Apresentação.</li>
            <li>Na etapa Treinamento, envie o arquivo baixado aqui. Baixe e envie de novo quando quiser atualizar os produtos.</li>
            <li>Cole as regras de comportamento onde o Suportify pede a persona e os limites do agente, teste e ative no seu WhatsApp.</li>
            <li>Com o número ativo, o botão Cotar importação do site pode abrir a conversa direto com o agente.</li>
          </ol>
          <Copiavel titulo="Nome do agente" texto={d.agente.nome} linhas={1} />
          <Copiavel titulo="Descrição" texto={d.agente.descricao} linhas={2} />
          <Copiavel titulo="Comportamento e limites" texto={d.agente.comportamento} linhas={9} />
          <Copiavel titulo={`Base de conhecimento · gerada às ${hora(d.gerado_em)}`} texto={d.texto} linhas={12} />
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Integracoes                                                         */
/* ------------------------------------------------------------------ */

function Integracoes() {
  const { dados: lista, erro, carregando } = useDados(carregarIntegracoes, 15000);
  return (
    <>
      <Estado erro={erro} carregando={carregando} dados={lista} />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
        {(lista || []).map((i) => (
          <Card key={i.id}>
            <div className="mb-2 flex items-center gap-2">
              <h2 className="mr-auto text-base font-semibold">{i.nome}</h2>
              {i.ok ? <Selo tom="ok"><CheckCircle2 className="size-3" />Ligada</Selo> : <Selo tom="alerta"><CircleAlert className="size-3" />Pendente</Selo>}
            </div>
            <p className="text-xs text-muted-foreground">{i.via}</p>
            <p className="mt-2 text-sm break-words">{i.detalhe}</p>
            {i.atualizado_em && <p className="mt-2 text-xs text-muted-foreground">Última atividade: {hora(i.atualizado_em)}</p>}
          </Card>
        ))}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Aplicativo                                                          */
/* ------------------------------------------------------------------ */

const TODAS_AS_TELAS = [
  ['como-funciona', 'Como funciona', CircleHelp, ComoFunciona, 'O caminho de um produto, as fontes e como ler os números', 'Visão geral'],
  ['radar', 'Radar de tendências', IconeRadar, Radar, 'O que está em alta em cada mercado, com a fonte de cada sinal', 'Visão geral'],
  ['importados', 'Importados → Brasil', Ship, Importados, 'O que o Brasil compra da China e dos EUA, no Mercado Livre e na Shopee', 'Visão geral'],
  ['painel', 'Painel', LayoutDashboard, Painel, 'Mineração ao vivo e resumo do dia', 'Visão geral'],
  ['alta', 'Em alta', TrendingUp, EmAlta, 'Produtos aptos que subiram no ranking do Mercado Livre', 'Visão geral'],
  ['analise', 'Análise de item', PackageSearch, AnaliseDeItem, 'Pesquisas relacionadas a um produto: parecidos, concorrência, preço e custo na China', 'Marketplaces'],
  ['mais-vendidos', 'Mais vendidos', TrendingUp, () => <MaisVendidos />, 'Por marketplace e categoria, com filtro por gênero', 'Marketplaces'],
  ['ml', 'Mercado Livre · Brasil', Store, MercadoLivreBrasil, 'Ranking do Mercado Livre Brasil: a demanda que a Compra Internacional atende', 'Marketplaces'],
  ['ml-mx', 'Mercado Libre · México', Store, MercadoLivreMexico, 'Ranking do Mercado Libre México, com preços em pesos', 'Marketplaces'],
  ['ml-china', 'ML Internacional · China', Globe, InternacionalChina, 'Mercado Livre, Compra Internacional com envio da China', 'Marketplaces'],
  ['ml-eua', 'ML Internacional · EUA', Globe, InternacionalEua, 'Mercado Livre, Compra Internacional com envio dos Estados Unidos', 'Marketplaces'],
  ['china', 'China (JoomPro)', Ship, China, 'Produtos importáveis da China, com par no Mercado Livre', 'Fornecimento'],
  ['amazon', 'Amazon', PackageSearch, Amazon, 'Os produtos cotados buscados na Amazon, pela API oficial', 'Marketplaces'],
  ['shopee', 'Shopee', ShoppingBag, Shopee, 'Mais vendidos da Shopee Brasil, pelo JoomPulse', 'Marketplaces'],
  ['alibaba', 'Alibaba', Factory, Alibaba, 'Fornecedores cotados para os produtos do Mercado Livre', 'Fornecimento'],
  ['cotacoes', 'Cotações', FileSpreadsheet, Cotacoes, 'Pacotes enviados ao Accio Work e comparação lado a lado', 'Fornecimento'],
  ['razao', 'Razão', BookOpenText, Razao, 'Planilha composta ou de um marketplace por vez', 'Fornecimento'],
  ['atendimento', 'Atendimento', Headset, Atendimento, 'Agente do Suportify no WhatsApp', 'Operação'],
  ['pedidos', 'Pedidos ao Claude', Bot, Pedidos, 'Fila do que só o Claude executa', 'Operação'],
  ['integracoes', 'Integrações', Plug, Integracoes, 'Situação de cada ligação', 'Operação'],
];
const COM_BUSCA = new Set(['mais-vendidos', 'ml-china', 'ml-eua', 'ml', 'ml-mx', 'shopee', 'china', 'alibaba', 'amazon']);
// Pedidos e Integracoes falam com o backend deste computador; na versao hospedada ficam de fora.
const TELAS = TODAS_AS_TELAS.filter(([id]) => !comSupabase || !['atendimento', 'pedidos', 'integracoes'].includes(id));
const GRUPOS = [...new Set(TELAS.map((t) => t[5]))];

export default function App() {
  const [sessao, setSessao] = useState(undefined);
  const [tela, setTela] = useState('radar');
  const [busca, setBusca] = useState('');
  // A janela de ajuda abre sozinha so na primeira visita deste navegador.
  const [ajuda, setAjuda] = useState(() => { try { return !localStorage.getItem('cms-ajuda-vista'); } catch (_) { return false; } });
  const fecharAjuda = useCallback(() => { setAjuda(false); try { localStorage.setItem('cms-ajuda-vista', '1'); } catch (_) { /* sem armazenamento */ } }, []);

  useEffect(() => {
    if (!comSupabase) return undefined;
    supabase.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = supabase.auth.onAuthStateChange((_evento, s) => setSessao(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (comSupabase && sessao === undefined) return null;
  if (comSupabase && !sessao) return <Login />;

  const [, titulo, , Tela, subtitulo] = tela === 'busca'
    ? [null, 'Busca em todas as fontes', null, null, 'Mercado Livre, Compra Internacional, Shopee, China e Paraguai']
    : TELAS.find(([id]) => id === tela);
  return (
    <div className="min-h-screen md:grid md:grid-cols-[232px_1fr]">
      <aside className="barra border-b bg-sidebar p-3 md:sticky md:top-0 md:h-screen md:border-r md:border-b-0">
        <div className="px-2 py-2"><Marca sub="Mesa de importação" /></div>
        <nav className="mt-2 flex gap-1 overflow-x-auto md:mt-3 md:block md:max-h-[calc(100vh-150px)] md:overflow-x-visible md:overflow-y-auto" aria-label="Seções">
          {GRUPOS.map((grupo) => (
            <div key={grupo} className="contents md:mb-3 md:block">
              <div className="hidden px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase md:block">{grupo}</div>
              {TELAS.filter((t) => t[5] === grupo).map(([id, rotulo, Icone]) => (
                <button key={id} onClick={() => setTela(id)} aria-current={tela === id ? 'page' : undefined}
                  className={`flex shrink-0 items-center gap-2.5 rounded-md px-3 py-1.5 text-sm font-medium transition md:w-full ${tela === id ? 'bg-accent text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                  <Icone className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{rotulo}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="mt-4 hidden px-3 text-xs text-muted-foreground md:block">
          {comSupabase
            ? <><div className="truncate">{sessao.user.email}</div><button className="mt-1 underline" onClick={() => supabase.auth.signOut()}>Sair</button></>
            : 'Rodando neste computador'}
        </div>
      </aside>
      <div className="min-w-0">
        <header className="flex flex-wrap items-center gap-3 border-b bg-background px-4 py-4 md:sticky md:top-0 md:z-10 md:px-8">
          <div className="mr-auto min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">{titulo}</h1>
            <p className="text-sm text-muted-foreground">{subtitulo}</p>
          </div>
          <button onClick={() => setAjuda(true)} className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
            <CircleHelp className="size-4" aria-hidden="true" />Como funciona
          </button>
          {(
            <label className="relative block w-full sm:w-80">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && busca.trim()) setTela('busca'); }}
                placeholder={COM_BUSCA.has(tela) ? 'Filtrar esta lista · Enter busca em tudo' : 'Buscar produto em todos os marketplaces'}
                aria-label="Buscar produto" className="h-9 w-full rounded-md border bg-background pr-3 pl-9 text-sm outline-none focus:ring-2 focus:ring-primary/40" />
            </label>
          )}
        </header>
        <main className="px-4 py-5 md:px-8"><Busca.Provider value={COM_BUSCA.has(tela) ? busca : ''}>{tela === 'busca' ? <BuscaGlobal busca={busca} /> : <Tela />}</Busca.Provider></main>
        <footer className="px-4 pb-6 text-xs text-muted-foreground md:px-8">
          A API do Mercado Livre informa posição no ranking, não quantidade vendida. Vendas e faturamento, quando aparecem, são estimativas do JoomPulse. Preço do Alibaba é preço de anúncio, não cotação FOB.
        </footer>
      </div>
      <JanelaDeAjuda aberta={ajuda} aoFechar={fecharAjuda} aoVerTudo={() => { fecharAjuda(); setTela('como-funciona'); }} />
    </div>
  );
}
