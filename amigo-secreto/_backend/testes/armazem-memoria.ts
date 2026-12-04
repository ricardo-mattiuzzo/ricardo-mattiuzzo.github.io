// Armazém em memória para testar a API fora do Supabase.
import {
  type Armazem,
  type Convite,
  ConviteSumiu,
  NomeDuplicado,
  type Pergunta,
  type Reacao,
  type Recado,
  type Resposta,
} from "../funcao/core.ts";

export function criarArmazemMemoria(hashAnfitriao: string): Armazem & {
  convites: Convite[]; respostas: Map<string, Resposta>; reacoes: Reacao[]; perguntas: Pergunta[]; recados: Recado[];
} {
  const convites: Convite[] = [];
  const respostas = new Map<string, Resposta>();
  let reacoes: Reacao[] = [];
  let perguntas: Pergunta[] = [];
  let recados: Recado[] = [];
  const estado = {
    convites,
    respostas,
    get reacoes() { return reacoes; },
    get perguntas() { return perguntas; },
    get recados() { return recados; },
    async obterHashAnfitriao() { return hashAnfitriao; },
    async listarConvites() { return [...convites]; },
    async buscarConvitePorToken(token: string) { return convites.find((c) => c.token === token) ?? null; },
    async criarConvite(nome: string, token: string) {
      if (convites.some((c) => c.nome.toLowerCase() === nome.toLowerCase())) throw new NomeDuplicado();
      const convite = { id: crypto.randomUUID(), token, nome, criadoEm: new Date().toISOString() };
      convites.push(convite);
      return convite;
    },
    async removerConvite(id: string) {
      const i = convites.findIndex((c) => c.id === id);
      if (i < 0) return false;
      convites.splice(i, 1);
      respostas.delete(id);
      reacoes = reacoes.filter((r) => r.alvoId !== id && r.autorId !== id);
      perguntas = perguntas.filter((p) => p.alvoId !== id && p.autorId !== id);
      recados = recados.filter((r) => r.autorId !== id);
      return true;
    },
    async obterResposta(conviteId: string) { return respostas.get(conviteId) ?? null; },
    async listarRespostas() { return [...respostas.values()]; },
    async salvarResposta(resposta: Resposta) {
      if (!convites.some((c) => c.id === resposta.conviteId)) throw new ConviteSumiu();
      respostas.set(resposta.conviteId, resposta);
      return resposta;
    },
    async listarReacoes() { return [...reacoes]; },
    async alternarReacao(r: Reacao) {
      const igual = (x: Reacao) => x.alvoId === r.alvoId && x.autorId === r.autorId && x.emoji === r.emoji;
      if (reacoes.some(igual)) { reacoes = reacoes.filter((x) => !igual(x)); return false; }
      reacoes.push({ ...r });
      return true;
    },
    async listarPerguntas() { return perguntas.map((p) => ({ ...p })); },
    async criarPergunta(alvoId: string, autorId: string, texto: string, criadoEm: string) {
      const p = { id: crypto.randomUUID(), alvoId, autorId, texto, resposta: null, criadoEm, respondidoEm: null };
      perguntas.push(p);
      return { ...p };
    },
    async responderPergunta(id: string, resposta: string | null, respondidoEm: string | null) {
      const p = perguntas.find((x) => x.id === id);
      if (!p) return null;
      p.resposta = resposta; p.respondidoEm = respondidoEm;
      return { ...p };
    },
    async removerPergunta(id: string) {
      const antes = perguntas.length;
      perguntas = perguntas.filter((p) => p.id !== id);
      return perguntas.length < antes;
    },
    async listarRecados() { return [...recados]; },
    async criarRecado(autorId: string, texto: string, criadoEm: string) {
      const r = { id: crypto.randomUUID(), autorId, texto, criadoEm };
      recados.push(r);
      return r;
    },
    async removerRecado(id: string) {
      const antes = recados.length;
      recados = recados.filter((r) => r.id !== id);
      return recados.length < antes;
    },
  };
  return estado;
}
