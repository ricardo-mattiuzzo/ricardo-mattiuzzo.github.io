// Amigo Secreto de Chocolate — lógica da API.
// Sem dependências: só APIs padrão da Web (Request, Response, crypto).
// O acesso ao banco entra por meio da interface `Armazem`.

import { CATALOGO, LIMITES, type OpcaoCatalogo } from './catalogo.ts';

export { CATALOGO, LIMITES };

const OPCOES = new Map<string, OpcaoCatalogo>();
const ORDEM = new Map<string, number>();
for (const categoria of CATALOGO.categorias) {
  for (const opcao of categoria.opcoes) {
    ORDEM.set(opcao.id, OPCOES.size);
    OPCOES.set(opcao.id, opcao);
  }
}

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

// Observação: mantém parágrafos, sem espaços sobrando nem linhas em branco em excesso.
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

// ---------- Validação ----------

export function validarNome(valor: unknown): string {
  if (typeof valor !== 'string') throw invalido('Informe o nome da pessoa.', 'nome');
  const nome = limparLinha(valor);
  if (!nome) throw invalido('Informe o nome da pessoa.', 'nome');
  if (comprimento(nome) > LIMITES.nome) {
    throw invalido(`O nome pode ter até ${LIMITES.nome} caracteres.`, 'nome');
  }
  return nome;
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

export function gerarMarkdown(convites: Convite[], respostas: Resposta[], agora: Date): string {
  const porConvite = new Map(respostas.map((r) => [r.conviteId, r]));
  const ordenados = ordenarPorNome(convites);
  const respondidos = ordenados.filter((c) => porConvite.has(c.id));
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
      for (const linha of r.observacao.split(NL)) linhas.push(`> ${escaparMd(linha)}`);
      linhas.push('');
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

  async function exigirConvite(req: Request): Promise<Convite> {
    const token = req.headers.get('x-convite') ?? '';
    const convite = TOKEN_RE.test(token) ? await armazem.buscarConvitePorToken(token) : null;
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

  async function rotear(req: Request): Promise<Response> {
    const caminho = new URL(req.url).pathname;
    const inicio = caminho.indexOf(PREFIXO);
    let rota = inicio >= 0 ? caminho.slice(inicio + PREFIXO.length) : '';
    while (rota.endsWith('/')) rota = rota.slice(0, -1);
    if (!rota) rota = '/';
    const metodo = req.method.toUpperCase();

    if (metodo === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cabecalhosCors(req) });
    }

    // Mural público: só respostas salvas, sem tokens nem identificadores.
    if (rota === '/mural' && metodo === 'GET') {
      const { convites, porConvite } = await listasSalvas();
      const listas = ordenarPorNome(convites)
        .filter((c) => porConvite.has(c.id))
        .map((c) => ({ nome: c.nome, ...publica(porConvite.get(c.id)!) }));
      return json(req, 200, { catalogo: CATALOGO, limites: LIMITES, listas });
    }

    // Área individual do convidado
    if (rota === '/convite' && metodo === 'GET') {
      const convite = await exigirConvite(req);
      const resposta = await armazem.obterResposta(convite.id);
      return json(req, 200, {
        catalogo: CATALOGO,
        limites: LIMITES,
        convite: { nome: convite.nome },
        resposta: resposta ? publica(resposta) : null,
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

    // Área reservada do anfitrião
    if (rota === '/anfitriao' && metodo === 'GET') {
      await exigirAnfitriao(req);
      const { convites, porConvite } = await listasSalvas();
      const ordenados = ordenarPorNome(convites);
      return json(req, 200, {
        catalogo: CATALOGO,
        limites: LIMITES,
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
          .map((c) => ({ nome: c.nome, ...publica(porConvite.get(c.id)!) })),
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

    const BASE_REMOVER = '/anfitriao/convites/';
    const idRemover = rota.startsWith(BASE_REMOVER) ? rota.slice(BASE_REMOVER.length) : '';
    const remover = idRemover !== '' && !idRemover.includes('/');
    if (remover && metodo === 'DELETE') {
      await exigirAnfitriao(req);
      const id = idRemover;
      const removido = UUID_RE.test(id) ? await armazem.removerConvite(id) : false;
      if (!removido) {
        throw new ErroApi(404, 'convite_nao_encontrado', 'Esse convite já não existe.');
      }
      return json(req, 200, { ok: true });
    }

    if (rota === '/anfitriao/exportar' && metodo === 'GET') {
      await exigirAnfitriao(req);
      const { convites, respostas } = await listasSalvas();
      const momento = agora();
      const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(momento);
      return new Response(gerarMarkdown(convites, respostas, momento), {
        status: 200,
        headers: {
          ...base(req),
          'content-type': 'text/markdown; charset=utf-8',
          'content-disposition': 'attachment; filename=' + ASPAS + `amigo-secreto-chocolates-${dia}.md` + ASPAS,
        },
      });
    }

    const rotasConhecidas = ['/mural', '/convite', '/anfitriao', '/anfitriao/convites', '/anfitriao/exportar'];
    if (rotasConhecidas.includes(rota) || remover) {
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
