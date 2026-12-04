// Amigo Secreto de Chocolate — lógica da API.
// Sem dependências: só APIs padrão da Web (Request, Response, crypto).
// O acesso ao banco entra por meio da interface `Armazem`.

import { CATALOGO, LIMITES, type OpcaoCatalogo, REACOES } from './catalogo.ts';

export { CATALOGO, LIMITES, REACOES };

const OPCOES = new Map<string, OpcaoCatalogo>();
const ORDEM = new Map<string, number>();
for (const categoria of CATALOGO.categorias) {
  for (const opcao of categoria.opcoes) {
    ORDEM.set(opcao.id, OPCOES.size);
    OPCOES.set(opcao.id, opcao);
  }
}
const EMOJIS = REACOES.map((r) => r.emoji);

// ---------- Tipos de dados ----------

export interface Convite {
  id: string;
  token: string;
  nome: string;
  criadoEm: string;
}

export interface Resposta {
  conviteId: string;
  opcoes: string[];
  detalhes: Record<string, string>;
  observacao: string;
  atualizadoEm: string;
}

export interface Reacao {
  alvoId: string;
  autorId: string;
  emoji: string;
}

export interface Pergunta {
  id: string;
  alvoId: string;
  autorId: string;
  texto: string;
  resposta: string | null;
  criadoEm: string;
  respondidoEm: string | null;
}

export interface Recado {
  id: string;
  autorId: string;
  texto: string;
  criadoEm: string;
}

export class NomeDuplicado extends Error {}
export class ConviteSumiu extends Error {}

export interface Armazem {
  obterHashAnfitriao(): Promise<string | null>;
  listarConvites(): Promise<Convite[]>;
  buscarConvitePorToken(token: string): Promise<Convite | null>;
  /** Lança NomeDuplicado se já houver convite com o mesmo nome. */
  criarConvite(nome: string, token: string): Promise<Convite>;
  removerConvite(id: string): Promise<boolean>;
  obterResposta(conviteId: string): Promise<Resposta | null>;
  listarRespostas(): Promise<Resposta[]>;
  /** Lança ConviteSumiu se o convite foi removido no meio do caminho. */
  salvarResposta(resposta: Resposta): Promise<Resposta>;

  listarReacoes(): Promise<Reacao[]>;
  /** Liga ou desliga a reação; devolve true se ela ficou ligada. */
  alternarReacao(reacao: Reacao): Promise<boolean>;

  listarPerguntas(): Promise<Pergunta[]>;
  criarPergunta(alvoId: string, autorId: string, texto: string, criadoEm: string): Promise<Pergunta>;
  responderPergunta(id: string, resposta: string | null, respondidoEm: string | null): Promise<Pergunta | null>;
  removerPergunta(id: string): Promise<boolean>;

  listarRecados(): Promise<Recado[]>;
  criarRecado(autorId: string, texto: string, criadoEm: string): Promise<Recado>;
  removerRecado(id: string): Promise<boolean>;
}

export interface Opcoes {
  /** Origens de navegador autorizadas (CORS). */
  origensPermitidas: (string | RegExp)[];
  agora?: () => Date;
}

// ---------- Utilidades ----------

const PREFIXO = '/amigo-secreto';
const TOKEN_RE = /^[A-Za-z0-9]{16,64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export function gerarToken(tamanho = 22): string {
  let token = '';
  const limite = Math.floor(256 / ALFABETO.length) * ALFABETO.length;
  while (token.length < tamanho) {
    const bytes = crypto.getRandomValues(new Uint8Array(tamanho));
    for (const b of bytes) {
      if (b < limite && token.length < tamanho) token += ALFABETO[b % ALFABETO.length];
    }
  }
  return token;
}

export async function sha256Hex(texto: string): Promise<string> {
  const dados = new TextEncoder().encode(texto);
  const hash = await crypto.subtle.digest('SHA-256', dados);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function igualSeguro(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

const NL = String.fromCharCode(10);
const CR = String.fromCharCode(13);
const BARRA = String.fromCharCode(92);
const ASPAS = String.fromCharCode(34);

const comprimento = (texto: string) => [...texto].length;

// Espaços incomuns (sem quebra, separadores de linha etc.) viram espaço comum.
const ESPACOS = [0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff];

// Troca caracteres de controle por espaço; com `manterQuebras`, preserva as quebras de linha.
function semControles(texto: string, manterQuebras: boolean): string {
  let saida = '';
  for (const ch of texto.normalize('NFC')) {
    const codigo = ch.codePointAt(0)!;
    if (codigo === 10 && manterQuebras) saida += ch;
    else if (codigo < 32 || codigo === 127 || ESPACOS.includes(codigo)) saida += ' ';
    else saida += ch;
  }
  return saida;
}

// Campos de uma linha: junta espaços e quebras em um espaço só.
function limparLinha(texto: string): string {
  return semControles(texto, false).split(' ').filter(Boolean).join(' ');
}

// Textos longos: mantém parágrafos, sem espaços sobrando nem linhas em branco em excesso.
function limparParagrafo(texto: string): string {
  const linhas = semControles(texto.split(CR + NL).join(NL).split(CR).join(NL), true)
    .split(NL)
    .map((linha) => linha.trimEnd());
  const saida: string[] = [];
  for (const linha of linhas) {
    const anteriorVazia = saida.length > 0 && saida[saida.length - 1] === '';
    if (linha === '' && (saida.length === 0 || anteriorVazia)) continue;
    saida.push(linha);
  }
  return saida.join(NL).trim();
}

class ErroApi extends Error {
  status: number;
  codigo: string;
  campo?: string;
  constructor(status: number, codigo: string, mensagem: string, campo?: string) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    this.campo = campo;
  }
}

const invalido = (mensagem: string, campo?: string) =>
  new ErroApi(400, 'dados_invalidos', mensagem, campo);

function objeto(corpo: unknown): Record<string, unknown> {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
    throw invalido('Envie os dados em formato JSON.');
  }
  return corpo as Record<string, unknown>;
}

// Texto obrigatório com limite; `paragrafo` mantém as quebras de linha.
function textoObrigatorio(
  valor: unknown,
  limite: number,
  campo: string,
  vazio: string,
  nomeCampo: string,
  paragrafo: boolean,
): string {
  if (typeof valor !== 'string') throw invalido(vazio, campo);
  const texto = paragrafo ? limparParagrafo(valor) : limparLinha(valor);
  if (!texto) throw invalido(vazio, campo);
  if (comprimento(texto) > limite) {
    throw invalido(`${nomeCampo} pode ter até ${limite} caracteres.`, campo);
  }
  return texto;
}

// ---------- Validação ----------

export function validarNome(valor: unknown): string {
  return textoObrigatorio(valor, LIMITES.nome, 'nome', 'Informe o nome da pessoa.', 'O nome', false);
}

export function validarResposta(corpo: unknown): {
  opcoes: string[];
  detalhes: Record<string, string>;
  observacao: string;
} {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
    throw invalido('Envie a lista em formato JSON.');
  }
  const dados = corpo as Record<string, unknown>;

  // Opções marcadas
  const brutas = dados.opcoes ?? [];
  if (!Array.isArray(brutas)) throw invalido('As opções devem vir em uma lista.', 'opcoes');
  if (brutas.length > OPCOES.size * 2) throw invalido('Há opções demais na lista.', 'opcoes');
  const marcadas = new Set<string>();
  for (const item of brutas) {
    if (typeof item !== 'string' || !OPCOES.has(item)) {
      throw invalido('A lista tem uma opção que não existe no catálogo.', 'opcoes');
    }
    marcadas.add(item);
  }
  const opcoes = [...marcadas].sort((a, b) => ORDEM.get(a)! - ORDEM.get(b)!);

  // Detalhes: só para opções que aceitam detalhe e que foram marcadas
  const detalhesBrutos = dados.detalhes ?? {};
  if (!detalhesBrutos || typeof detalhesBrutos !== 'object' || Array.isArray(detalhesBrutos)) {
    throw invalido('Os detalhes devem vir como um objeto.', 'detalhes');
  }
  const detalhes: Record<string, string> = {};
  for (const [id, valor] of Object.entries(detalhesBrutos as Record<string, unknown>)) {
    const opcao = OPCOES.get(id);
    if (!opcao || !opcao.detalhe) {
      throw invalido('Essa opção não aceita detalhe.', `detalhes.${id}`);
    }
    if (!marcadas.has(id)) {
      throw invalido(
        `Marque “${opcao.rotulo}” para poder detalhar essa combinação.`,
        `detalhes.${id}`,
      );
    }
    if (typeof valor !== 'string') {
      throw invalido('O detalhe deve ser um texto.', `detalhes.${id}`);
    }
    const texto = limparLinha(valor);
    if (comprimento(texto) > LIMITES.detalhe) {
      throw invalido(
        `O detalhe de “${opcao.rotulo}” pode ter até ${LIMITES.detalhe} caracteres.`,
        `detalhes.${id}`,
      );
    }
    if (texto) detalhes[id] = texto;
  }

  // Observação final
  const obsBruta = dados.observacao ?? '';
  if (typeof obsBruta !== 'string') throw invalido('A observação deve ser um texto.', 'observacao');
  const observacao = limparParagrafo(obsBruta);
  if (comprimento(observacao) > LIMITES.observacao) {
    throw invalido(
      `A observação pode ter até ${LIMITES.observacao} caracteres.`,
      'observacao',
    );
  }

  if (opcoes.length === 0 && !observacao) {
    throw invalido('Marque pelo menos uma opção ou escreva uma observação antes de salvar.');
  }

  return { opcoes, detalhes, observacao };
}

// ---------- Exportação em Markdown ----------

const ESPECIAIS_MD = BARRA + '`*_[]<>|#~';
const escaparMd = (texto: string) =>
  [...texto].map((ch) => (ESPECIAIS_MD.includes(ch) ? BARRA + ch : ch)).join('');

function dataHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const p = (tipo: string) => partes.find((x) => x.type === tipo)?.value ?? '';
  return `${p('day')}/${p('month')}/${p('year')} às ${p('hour')}:${p('minute')}`;
}

const ordenarPorNome = <T extends { nome: string }>(lista: T[]) =>
  [...lista].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' }));

const citar = (linhas: string[], texto: string) => {
  for (const linha of texto.split(NL)) linhas.push(`> ${escaparMd(linha)}`);
};

export function gerarMarkdown(
  convites: Convite[],
  respostas: Resposta[],
  agora: Date,
  extras: { perguntas?: Pergunta[]; reacoes?: Reacao[]; recados?: Recado[] } = {},
): string {
  const porConvite = new Map(respostas.map((r) => [r.conviteId, r]));
  const nomes = new Map(convites.map((c) => [c.id, c.nome]));
  const ordenados = ordenarPorNome(convites);
  const respondidos = ordenados.filter((c) => porConvite.has(c.id));
  const perguntas = extras.perguntas ?? [];
  const reacoes = extras.reacoes ?? [];
  const recados = (extras.recados ?? []).filter((r) => nomes.has(r.autorId));
  const linhas: string[] = [];

  linhas.push('# 🎄 Amigo Secreto de Chocolate: respostas da família', '');
  linhas.push(`Exportado em ${dataHora(agora.toISOString())} (horário de Brasília).`, '');
  linhas.push(
    `**${respondidos.length} de ${ordenados.length}** ${
      ordenados.length === 1 ? 'convidado respondeu' : 'convidados responderam'
    }.`,
    '',
  );

  linhas.push('## Respostas', '');
  if (respondidos.length === 0) linhas.push('Ninguém salvou a lista ainda.', '');

  for (const convite of respondidos) {
    const r = porConvite.get(convite.id)!;
    const marcadas = new Set(r.opcoes);
    linhas.push(`### ${escaparMd(convite.nome)}`, '');
    for (const categoria of CATALOGO.categorias) {
      const itens = categoria.opcoes.filter((o) => marcadas.has(o.id));
      if (itens.length === 0) continue;
      linhas.push(`**${categoria.titulo}**`, '');
      for (const opcao of itens) {
        const detalhe = opcao.detalhe ? r.detalhes[opcao.id] : undefined;
        linhas.push(
          detalhe
            ? `- ${opcao.rotulo} (${CATALOGO.perguntaDetalhe} ${escaparMd(detalhe)})`
            : `- ${opcao.rotulo}`,
        );
      }
      linhas.push('');
    }
    if (r.opcoes.length === 0) linhas.push('_Nenhuma opção marcada._', '');
    if (r.observacao) {
      linhas.push(`**${CATALOGO.perguntaFinal}**`, '');
      citar(linhas, r.observacao);
      linhas.push('');
    }
    const respondidas = perguntas
      .filter((p) => p.alvoId === convite.id && p.resposta)
      .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
    if (respondidas.length) {
      linhas.push('**Perguntas anônimas**', '');
      for (const p of respondidas) {
        linhas.push(`- Pergunta: ${escaparMd(p.texto)}`);
        linhas.push(`  Resposta: ${escaparMd(p.resposta!.split(NL).join(' '))}`);
      }
      linhas.push('');
    }
    const contagem = EMOJIS.map((e) => ({
      e,
      n: reacoes.filter((x) => x.alvoId === convite.id && x.emoji === e).length,
    })).filter((x) => x.n > 0);
    if (contagem.length) {
      linhas.push(`Reações: ${contagem.map((x) => `${x.e} ${x.n}`).join(', ')}`, '');
    }
    linhas.push(`_Atualizado em ${dataHora(r.atualizadoEm)}._`, '');
  }

  linhas.push('## Convites', '');
  if (ordenados.length === 0) {
    linhas.push('Nenhum convite criado ainda.', '');
  } else {
    linhas.push('| Convidado | Situação | Última atualização |', '| --- | --- | --- |');
    for (const convite of ordenados) {
      const r = porConvite.get(convite.id);
      linhas.push(
        `| ${escaparMd(convite.nome)} | ${r ? 'Respondeu' : 'Ainda não respondeu'} | ${
          r ? dataHora(r.atualizadoEm) : '—'
        } |`,
      );
    }
    linhas.push('');
  }

  if (recados.length) {
    linhas.push('## Recados da família', '');
    for (const r of [...recados].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))) {
      linhas.push(`**${escaparMd(nomes.get(r.autorId)!)}**, ${dataHora(r.criadoEm)}`, '');
      citar(linhas, r.texto);
      linhas.push('');
    }
  }

  return linhas.join(NL);
}

// ---------- Manipulador HTTP ----------

export function criarManipulador(armazem: Armazem, opcoes: Opcoes) {
  const agora = opcoes.agora ?? (() => new Date());

  function cabecalhosCors(req: Request): Record<string, string> {
    const origem = req.headers.get('origin');
    const cabecalhos: Record<string, string> = { vary: 'Origin' };
    if (!origem) return cabecalhos;
    const permitida = opcoes.origensPermitidas.some((o) =>
      typeof o === 'string' ? o === origem : o.test(origem)
    );
    if (permitida) {
      cabecalhos['access-control-allow-origin'] = origem;
      cabecalhos['access-control-allow-methods'] = 'GET, PUT, POST, DELETE, OPTIONS';
      cabecalhos['access-control-allow-headers'] = 'content-type, x-convite, x-anfitriao';
      cabecalhos['access-control-expose-headers'] = 'content-disposition';
      cabecalhos['access-control-max-age'] = '86400';
    }
    return cabecalhos;
  }

  const base = (req: Request) => ({
    ...cabecalhosCors(req),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });

  const json = (req: Request, status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), {
      status,
      headers: { ...base(req), 'content-type': 'application/json; charset=utf-8' },
    });

  async function lerJson(req: Request): Promise<unknown> {
    const texto = await req.text();
    if (new TextEncoder().encode(texto).length > LIMITES.corpoBytes) {
      throw new ErroApi(413, 'corpo_grande', 'A mensagem enviada é grande demais.');
    }
    try {
      return JSON.parse(texto);
    } catch {
      throw invalido('Não foi possível ler os dados enviados.');
    }
  }

  async function exigirAnfitriao(req: Request): Promise<void> {
    const token = req.headers.get('x-anfitriao') ?? '';
    const esperado = TOKEN_RE.test(token) ? await armazem.obterHashAnfitriao() : null;
    if (!esperado || !igualSeguro(await sha256Hex(token), esperado)) {
      throw new ErroApi(
        401,
        'anfitriao_invalido',
        'Este link de anfitrião não é válido. Confira se copiou o link reservado por inteiro.',
      );
    }
  }

  async function conviteOpcional(req: Request): Promise<Convite | null> {
    const token = req.headers.get('x-convite') ?? '';
    return TOKEN_RE.test(token) ? await armazem.buscarConvitePorToken(token) : null;
  }

  async function exigirConvite(req: Request): Promise<Convite> {
    const convite = await conviteOpcional(req);
    if (!convite) {
      throw new ErroApi(
        404,
        'convite_nao_encontrado',
        'Este convite não existe ou foi removido. Peça um novo link ao anfitrião.',
      );
    }
    return convite;
  }

  const publica = (r: Resposta) => ({
    opcoes: r.opcoes,
    detalhes: r.detalhes,
    observacao: r.observacao,
    atualizadoEm: r.atualizadoEm,
  });

  async function listasSalvas() {
    const [convites, respostas] = await Promise.all([
      armazem.listarConvites(),
      armazem.listarRespostas(),
    ]);
    const porConvite = new Map(respostas.map((r) => [r.conviteId, r]));
    return { convites, respostas, porConvite };
  }

  // Quem pode receber reações e perguntas: convite existente com lista salva.
  async function exigirAlvo(id: unknown): Promise<Convite> {
    const alvo = typeof id === 'string' && UUID_RE.test(id)
      ? (await armazem.listarConvites()).find((c) => c.id === id)
      : undefined;
    if (!alvo || !(await armazem.obterResposta(alvo.id))) {
      throw new ErroApi(404, 'lista_nao_encontrada', 'Essa lista não está mais no mural. Atualize a página.');
    }
    return alvo;
  }

  const contarReacoes = (reacoes: Reacao[], alvoId: string) => {
    const contagem: Record<string, number> = {};
    for (const e of EMOJIS) contagem[e] = 0;
    for (const r of reacoes) if (r.alvoId === alvoId && Object.hasOwn(contagem, r.emoji)) contagem[r.emoji]++;
    return contagem;
  };

  const perguntaPublica = (p: Pergunta) => ({
    id: p.id,
    texto: p.texto,
    resposta: p.resposta,
    criadoEm: p.criadoEm,
    respondidoEm: p.respondidoEm,
  });

  const porData = <T extends { criadoEm: string }>(lista: T[]) =>
    [...lista].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));

  async function montarMural(eu: Convite | null) {
    const [{ convites, porConvite }, reacoes, perguntas, recados] = await Promise.all([
      listasSalvas(),
      armazem.listarReacoes(),
      armazem.listarPerguntas(),
      armazem.listarRecados(),
    ]);
    const nomes = new Map(convites.map((c) => [c.id, c.nome]));
    const listas = ordenarPorNome(convites)
      .filter((c) => porConvite.has(c.id))
      .map((c) => ({
        id: c.id,
        nome: c.nome,
        ...publica(porConvite.get(c.id)!),
        reacoes: contarReacoes(reacoes, c.id),
        minhasReacoes: eu
          ? reacoes.filter((r) => r.alvoId === c.id && r.autorId === eu.id).map((r) => r.emoji)
          : [],
        perguntas: porData(perguntas.filter((p) => p.alvoId === c.id && p.resposta)).map(perguntaPublica),
        minhasPendentes: eu
          ? perguntas.filter((p) => p.alvoId === c.id && p.autorId === eu.id && !p.resposta).length
          : 0,
      }));
    const mural = porData(recados.filter((r) => nomes.has(r.autorId)))
      .reverse()
      .map((r) => ({
        id: r.id,
        nome: nomes.get(r.autorId)!,
        texto: r.texto,
        criadoEm: r.criadoEm,
        meu: !!eu && r.autorId === eu.id,
      }));
    return {
      catalogo: CATALOGO,
      limites: LIMITES,
      reacoesDisponiveis: REACOES,
      eu: eu
        ? {
          id: eu.id,
          nome: eu.nome,
          salvouLista: porConvite.has(eu.id),
          perguntasNovas: perguntas.filter((p) => p.alvoId === eu.id && !p.resposta).length,
        }
        : null,
      listas,
      recados: mural,
    };
  }

  async function rotear(req: Request): Promise<Response> {
    const caminho = new URL(req.url).pathname;
    const inicio = caminho.indexOf(PREFIXO);
    let rota = inicio >= 0 ? caminho.slice(inicio + PREFIXO.length) : '';
    while (rota.endsWith('/')) rota = rota.slice(0, -1);
    if (!rota) rota = '/';
    const partes = rota.split('/').slice(1);
    const metodo = req.method.toUpperCase();
    const comId = (a: string, b: string) => partes.length === 3 && partes[0] === a && partes[1] === b;

    if (metodo === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cabecalhosCors(req) });
    }

    // Mural: público; com x-convite válido, mostra também o que é da pessoa.
    if (rota === '/mural' && metodo === 'GET') {
      return json(req, 200, await montarMural(await conviteOpcional(req)));
    }

    // Área individual do convidado
    if (rota === '/convite' && metodo === 'GET') {
      const convite = await exigirConvite(req);
      const [resposta, perguntas] = await Promise.all([
        armazem.obterResposta(convite.id),
        armazem.listarPerguntas(),
      ]);
      return json(req, 200, {
        catalogo: CATALOGO,
        limites: LIMITES,
        convite: { nome: convite.nome },
        resposta: resposta ? publica(resposta) : null,
        perguntas: porData(perguntas.filter((p) => p.alvoId === convite.id)).map(perguntaPublica),
      });
    }

    if (rota === '/convite' && metodo === 'PUT') {
      const convite = await exigirConvite(req);
      const dados = validarResposta(await lerJson(req));
      try {
        const salva = await armazem.salvarResposta({
          conviteId: convite.id,
          ...dados,
          atualizadoEm: agora().toISOString(),
        });
        return json(req, 200, { resposta: publica(salva) });
      } catch (erro) {
        if (erro instanceof ConviteSumiu) {
          throw new ErroApi(
            404,
            'convite_nao_encontrado',
            'Este convite foi removido. Peça um novo link ao anfitrião.',
          );
        }
        throw erro;
      }
    }

    // Reações: liga ou desliga uma reação na lista de outra pessoa.
    if (rota === '/convite/reacoes' && metodo === 'POST') {
      const eu = await exigirConvite(req);
      const corpo = objeto(await lerJson(req));
      if (typeof corpo.emoji !== 'string' || !EMOJIS.includes(corpo.emoji)) {
        throw invalido('Essa reação não existe.', 'emoji');
      }
      const alvo = await exigirAlvo(corpo.alvo);
      if (alvo.id === eu.id) throw invalido('Não dá para reagir à própria lista.', 'alvo');
      const ligada = await armazem.alternarReacao({ alvoId: alvo.id, autorId: eu.id, emoji: corpo.emoji });
      const reacoes = await armazem.listarReacoes();
      return json(req, 200, {
        ligada,
        reacoes: contarReacoes(reacoes, alvo.id),
        minhasReacoes: reacoes.filter((r) => r.alvoId === alvo.id && r.autorId === eu.id).map((r) => r.emoji),
      });
    }

    // Perguntas anônimas: alguém pergunta, a dona da lista responde.
    if (rota === '/convite/perguntas' && metodo === 'POST') {
      const eu = await exigirConvite(req);
      const corpo = objeto(await lerJson(req));
      const alvo = await exigirAlvo(corpo.alvo);
      if (alvo.id === eu.id) throw invalido('Não dá para fazer pergunta para a própria lista.', 'alvo');
      const texto = textoObrigatorio(corpo.texto, LIMITES.pergunta, 'texto', 'Escreva a pergunta antes de enviar.', 'A pergunta', false);
      const pendentes = (await armazem.listarPerguntas()).filter((p) => p.autorId === eu.id && !p.resposta);
      if (pendentes.length >= LIMITES.perguntasPendentesPorAutor) {
        throw new ErroApi(
          409,
          'limite_perguntas',
          `Você já tem ${pendentes.length} perguntas esperando resposta. Espere responderem para mandar mais.`,
        );
      }
      const pergunta = await armazem.criarPergunta(alvo.id, eu.id, texto, agora().toISOString());
      return json(req, 201, { pergunta: { id: pergunta.id, texto: pergunta.texto } });
    }

    if (comId('convite', 'perguntas') && (metodo === 'PUT' || metodo === 'DELETE')) {
      const eu = await exigirConvite(req);
      const id = partes[2];
      const pergunta = UUID_RE.test(id)
        ? (await armazem.listarPerguntas()).find((p) => p.id === id && p.alvoId === eu.id)
        : undefined;
      if (!pergunta) throw new ErroApi(404, 'pergunta_nao_encontrada', 'Essa pergunta não existe mais.');
      if (metodo === 'DELETE') {
        await armazem.removerPergunta(id);
        return json(req, 200, { ok: true });
      }
      const corpo = objeto(await lerJson(req));
      const resposta = textoObrigatorio(corpo.resposta, LIMITES.resposta, 'resposta', 'Escreva a resposta antes de enviar.', 'A resposta', true);
      const salva = await armazem.responderPergunta(id, resposta, agora().toISOString());
      if (!salva) throw new ErroApi(404, 'pergunta_nao_encontrada', 'Essa pergunta não existe mais.');
      return json(req, 200, { pergunta: perguntaPublica(salva) });
    }

    // Recados no mural
    if (rota === '/convite/recados' && metodo === 'POST') {
      const eu = await exigirConvite(req);
      const corpo = objeto(await lerJson(req));
      const texto = textoObrigatorio(corpo.texto, LIMITES.recado, 'texto', 'Escreva o recado antes de enviar.', 'O recado', true);
      const todos = await armazem.listarRecados();
      if (todos.filter((r) => r.autorId === eu.id).length >= LIMITES.recadosPorAutor) {
        throw new ErroApi(409, 'limite_recados', `Cada pessoa pode deixar até ${LIMITES.recadosPorAutor} recados. Apague um antigo para escrever outro.`);
      }
      if (todos.length >= LIMITES.recadosTotal) {
        throw new ErroApi(409, 'limite_recados', 'O mural de recados está cheio. Peça ao anfitrião para liberar espaço.');
      }
      const recado = await armazem.criarRecado(eu.id, texto, agora().toISOString());
      return json(req, 201, { recado: { id: recado.id, nome: eu.nome, texto: recado.texto, criadoEm: recado.criadoEm, meu: true } });
    }

    if (comId('convite', 'recados') && metodo === 'DELETE') {
      const eu = await exigirConvite(req);
      const id = partes[2];
      const recado = UUID_RE.test(id)
        ? (await armazem.listarRecados()).find((r) => r.id === id && r.autorId === eu.id)
        : undefined;
      if (!recado) throw new ErroApi(404, 'recado_nao_encontrado', 'Esse recado não existe mais.');
      await armazem.removerRecado(id);
      return json(req, 200, { ok: true });
    }

    // Área reservada do anfitrião
    if (rota === '/anfitriao' && metodo === 'GET') {
      await exigirAnfitriao(req);
      const [{ convites, porConvite }, perguntas, recados, reacoes] = await Promise.all([
        listasSalvas(),
        armazem.listarPerguntas(),
        armazem.listarRecados(),
        armazem.listarReacoes(),
      ]);
      const nomes = new Map(convites.map((c) => [c.id, c.nome]));
      const ordenados = ordenarPorNome(convites);
      return json(req, 200, {
        catalogo: CATALOGO,
        limites: LIMITES,
        reacoesDisponiveis: REACOES,
        convites: ordenados.map((c) => ({
          id: c.id,
          nome: c.nome,
          token: c.token,
          criadoEm: c.criadoEm,
          respondeu: porConvite.has(c.id),
          atualizadoEm: porConvite.get(c.id)?.atualizadoEm ?? null,
        })),
        listas: ordenados
          .filter((c) => porConvite.has(c.id))
          .map((c) => ({
            id: c.id,
            nome: c.nome,
            ...publica(porConvite.get(c.id)!),
            reacoes: contarReacoes(reacoes, c.id),
            perguntas: porData(perguntas.filter((p) => p.alvoId === c.id && p.resposta)).map(perguntaPublica),
          })),
        perguntas: porData(perguntas).reverse().map((p) => ({
          id: p.id,
          de: nomes.get(p.autorId) ?? '',
          para: nomes.get(p.alvoId) ?? '',
          texto: p.texto,
          resposta: p.resposta,
          criadoEm: p.criadoEm,
        })),
        recados: porData(recados.filter((r) => nomes.has(r.autorId))).reverse().map((r) => ({
          id: r.id,
          nome: nomes.get(r.autorId)!,
          texto: r.texto,
          criadoEm: r.criadoEm,
        })),
      });
    }

    if (rota === '/anfitriao/convites' && metodo === 'POST') {
      await exigirAnfitriao(req);
      const corpo = await lerJson(req);
      const nome = validarNome((corpo as Record<string, unknown> | null)?.nome);
      const existentes = await armazem.listarConvites();
      if (existentes.length >= LIMITES.convites) {
        throw new ErroApi(
          409,
          'limite_convites',
          `O limite é de ${LIMITES.convites} convites. Remova algum para criar outro.`,
        );
      }
      try {
        const convite = await armazem.criarConvite(nome, gerarToken());
        return json(req, 201, {
          convite: {
            id: convite.id,
            nome: convite.nome,
            token: convite.token,
            criadoEm: convite.criadoEm,
            respondeu: false,
            atualizadoEm: null,
          },
        });
      } catch (erro) {
        if (erro instanceof NomeDuplicado) {
          throw new ErroApi(
            409,
            'nome_duplicado',
            `Já existe um convite para “${nome}”. Use um sobrenome ou apelido para diferenciar.`,
            'nome',
          );
        }
        throw erro;
      }
    }

    const moderar: Record<string, (id: string) => Promise<boolean>> = {
      convites: (id) => armazem.removerConvite(id),
      perguntas: (id) => armazem.removerPergunta(id),
      recados: (id) => armazem.removerRecado(id),
    };
    if (partes.length === 3 && partes[0] === 'anfitriao' && Object.hasOwn(moderar, partes[1]) && metodo === 'DELETE') {
      await exigirAnfitriao(req);
      const id = partes[2];
      const removido = UUID_RE.test(id) ? await moderar[partes[1]](id) : false;
      if (!removido) {
        throw new ErroApi(404, 'nao_encontrado', 'Isso já não existe.');
      }
      return json(req, 200, { ok: true });
    }

    if (rota === '/anfitriao/exportar' && metodo === 'GET') {
      await exigirAnfitriao(req);
      const [{ convites, respostas }, perguntas, reacoes, recados] = await Promise.all([
        listasSalvas(),
        armazem.listarPerguntas(),
        armazem.listarReacoes(),
        armazem.listarRecados(),
      ]);
      const momento = agora();
      const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(momento);
      return new Response(gerarMarkdown(convites, respostas, momento, { perguntas, reacoes, recados }), {
        status: 200,
        headers: {
          ...base(req),
          'content-type': 'text/markdown; charset=utf-8',
          'content-disposition': 'attachment; filename=' + ASPAS + `amigo-secreto-chocolates-${dia}.md` + ASPAS,
        },
      });
    }

    const rotasConhecidas = [
      '/mural', '/convite', '/convite/reacoes', '/convite/perguntas', '/convite/recados',
      '/anfitriao', '/anfitriao/convites', '/anfitriao/exportar',
    ];
    const comIdConhecido = comId('convite', 'perguntas') || comId('convite', 'recados') ||
      (partes.length === 3 && partes[0] === 'anfitriao' && Object.hasOwn(moderar, partes[1]));
    if (rotasConhecidas.includes(rota) || comIdConhecido) {
      throw new ErroApi(405, 'metodo_nao_permitido', 'Esse tipo de pedido não é aceito aqui.');
    }
    throw new ErroApi(404, 'rota_nao_encontrada', 'Endereço não encontrado.');
  }

  return async function manipular(req: Request): Promise<Response> {
    try {
      return await rotear(req);
    } catch (erro) {
      if (erro instanceof ErroApi) {
        return json(req, erro.status, {
          erro: { codigo: erro.codigo, mensagem: erro.message, campo: erro.campo },
        });
      }
      console.error('Erro inesperado:', erro);
      return json(req, 500, {
        erro: {
          codigo: 'erro_interno',
          mensagem: 'Algo deu errado do nosso lado. Tente de novo em instantes.',
        },
      });
    }
  };
}
