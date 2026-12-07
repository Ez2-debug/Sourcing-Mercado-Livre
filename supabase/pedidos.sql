-- Conecta Market Sourcing: pedidos ao Claude feitos pelo site hospedado.
--
-- Rode este arquivo uma vez no SQL Editor do projeto, depois de hospedagem.sql.
-- Pode ser rodado de novo sem perder dados.
--
-- Quem entrou com login pode CRIAR um pedido (analise de item, atualizacao dos
-- mais vendidos ou texto livre) e LER a lista. Nao pode alterar nem apagar:
-- isso fica com o minerador, que usa a chave secreta, le os pedidos novos,
-- coloca na fila do Claude no computador e devolve a situacao.

create table if not exists public.chs_pedidos (
  id             uuid primary key default gen_random_uuid(),
  tipo           text not null check (tipo in ('analise-item', 'mais-vendidos', 'livre')),
  alvo           text not null default '' check (char_length(alvo) <= 1000),
  texto          text not null default '' check (char_length(texto) <= 1000),
  criado_por     uuid not null default auth.uid(),
  criado_em      timestamptz not null default now(),
  situacao       text not null default 'pendente' check (situacao in ('pendente', 'na fila', 'concluido', 'falhou')),
  pedido_local   text,
  resultado      text,
  atualizado_em  timestamptz not null default now()
);

alter table public.chs_pedidos enable row level security;

drop policy if exists "chs_pedidos leitura logada" on public.chs_pedidos;
create policy "chs_pedidos leitura logada" on public.chs_pedidos
  for select to authenticated using (true);

-- Criar so pedido novo, em nome de quem esta logado, ainda pendente.
drop policy if exists "chs_pedidos criacao logada" on public.chs_pedidos;
create policy "chs_pedidos criacao logada" on public.chs_pedidos
  for insert to authenticated
  with check (criado_por = auth.uid() and situacao = 'pendente' and pedido_local is null and resultado is null);
