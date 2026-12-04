// Armazém em memória para testar a API fora do Supabase.
import {
  type Armazem,
  type Convite,
  ConviteSumiu,
  NomeDuplicado,
  type Resposta,
} from "../funcao/core.ts";

export function criarArmazemMemoria(hashAnfitriao: string): Armazem & { convites: Convite[]; respostas: Map<string, Resposta> } {
  const convites: Convite[] = [];
  const respostas = new Map<string, Resposta>();
  return {
    convites,
    respostas,
    async obterHashAnfitriao() {
      return hashAnfitriao;
    },
    async listarConvites() {
      return [...convites];
    },
    async buscarConvitePorToken(token) {
      return convites.find((c) => c.token === token) ?? null;
    },
    async criarConvite(nome, token) {
      if (convites.some((c) => c.nome.toLowerCase() === nome.toLowerCase())) throw new NomeDuplicado();
      const convite = { id: crypto.randomUUID(), token, nome, criadoEm: new Date().toISOString() };
      convites.push(convite);
      return convite;
    },
    async removerConvite(id) {
      const i = convites.findIndex((c) => c.id === id);
      if (i < 0) return false;
      convites.splice(i, 1);
      respostas.delete(id);
      return true;
    },
    async obterResposta(conviteId) {
      return respostas.get(conviteId) ?? null;
    },
    async listarRespostas() {
      return [...respostas.values()];
    },
    async salvarResposta(resposta) {
      if (!convites.some((c) => c.id === resposta.conviteId)) throw new ConviteSumiu();
      respostas.set(resposta.conviteId, resposta);
      return resposta;
    },
  };
}
