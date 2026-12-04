// Amigo Secreto de Chocolate — função de borda do Supabase.
// Liga a lógica de core.ts ao banco do projeto.
// verify_jwt fica desligado: a própria função autentica pelos links
// (cabeçalhos x-convite e x-anfitriao); o mural é público por definição.

import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  type Armazem,
  type Convite,
  ConviteSumiu,
  criarManipulador,
  NomeDuplicado,
  type Pergunta,
  type Recado,
  type Resposta,
} from './core.ts';

// Sites autorizados a chamar a API pelo navegador.
// Se o site mudar de endereço, acrescente a nova origem aqui.
const ORIGENS_PERMITIDAS = ['https://ricardo-mattiuzzo.github.io'];

function chaveSecreta(): string {
  try {
    const novas = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    if (typeof novas?.default === 'string' && novas.default) return novas.default;
  } catch {
    // segue para a chave antiga
  }
  const antiga = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (antiga) return antiga;
  throw new Error('Nenhuma chave secreta do Supabase disponível na função.');
}

const banco = createClient(Deno.env.get('SUPABASE_URL')!, chaveSecreta(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

type LinhaConvite = { id: string; token: string; nome: string; criado_em: string };
type LinhaResposta = {
  convite_id: string;
  opcoes: string[];
  detalhes: Record<string, string>;
  observacao: string;
  atualizado_em: string;
};

const paraConvite = (l: LinhaConvite): Convite => ({
  id: l.id,
  token: l.token,
  nome: l.nome,
  criadoEm: l.criado_em,
});

const paraResposta = (l: LinhaResposta): Resposta => ({
  conviteId: l.convite_id,
  opcoes: l.opcoes ?? [],
  detalhes: l.detalhes ?? {},
  observacao: l.observacao ?? '',
  atualizadoEm: l.atualizado_em,
});

type LinhaPergunta = {
  id: string;
  alvo_id: string;
  autor_id: string;
  texto: string;
  resposta: string | null;
  criado_em: string;
  respondido_em: string | null;
};
type LinhaRecado = { id: string; autor_id: string; texto: string; criado_em: string };

const paraPergunta = (l: LinhaPergunta): Pergunta => ({
  id: l.id,
  alvoId: l.alvo_id,
  autorId: l.autor_id,
  texto: l.texto,
  resposta: l.resposta,
  criadoEm: l.criado_em,
  respondidoEm: l.respondido_em,
});

const paraRecado = (l: LinhaRecado): Recado => ({
  id: l.id,
  autorId: l.autor_id,
  texto: l.texto,
  criadoEm: l.criado_em,
});

const COLUNAS_PERGUNTA = 'id, alvo_id, autor_id, texto, resposta, criado_em, respondido_em';
const COLUNAS_RECADO = 'id, autor_id, texto, criado_em';
const COLUNAS_CONVITE = 'id, token, nome, criado_em';
const COLUNAS_RESPOSTA = 'convite_id, opcoes, detalhes, observacao, atualizado_em';

const armazem: Armazem = {
  async obterHashAnfitriao() {
    const { data, error } = await banco
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'anfitriao_hash')
      .maybeSingle();
    if (error) throw error;
    return data?.valor ?? null;
  },

  async listarConvites() {
    const { data, error } = await banco
      .from('convites')
      .select(COLUNAS_CONVITE)
      .order('criado_em', { ascending: true });
    if (error) throw error;
    return (data as LinhaConvite[]).map(paraConvite);
  },

  async buscarConvitePorToken(token) {
    const { data, error } = await banco
      .from('convites')
      .select(COLUNAS_CONVITE)
      .eq('token', token)
      .maybeSingle();
    if (error) throw error;
    return data ? paraConvite(data as LinhaConvite) : null;
  },

  async criarConvite(nome, token) {
    const { data, error } = await banco
      .from('convites')
      .insert({ nome, token })
      .select(COLUNAS_CONVITE)
      .single();
    if (error) {
      if (error.code === '23505') throw new NomeDuplicado();
      throw error;
    }
    return paraConvite(data as LinhaConvite);
  },

  async removerConvite(id) {
    const { data, error } = await banco.from('convites').delete().eq('id', id).select('id');
    if (error) throw error;
    return (data?.length ?? 0) > 0;
  },

  async obterResposta(conviteId) {
    const { data, error } = await banco
      .from('respostas')
      .select(COLUNAS_RESPOSTA)
      .eq('convite_id', conviteId)
      .maybeSingle();
    if (error) throw error;
    return data ? paraResposta(data as LinhaResposta) : null;
  },

  async listarRespostas() {
    const { data, error } = await banco.from('respostas').select(COLUNAS_RESPOSTA);
    if (error) throw error;
    return (data as LinhaResposta[]).map(paraResposta);
  },

  async salvarResposta(resposta) {
    const { data, error } = await banco
      .from('respostas')
      .upsert(
        {
          convite_id: resposta.conviteId,
          opcoes: resposta.opcoes,
          detalhes: resposta.detalhes,
          observacao: resposta.observacao,
          atualizado_em: resposta.atualizadoEm,
        },
        { onConflict: 'convite_id' },
      )
      .select(COLUNAS_RESPOSTA)
      .single();
    if (error) {
      if (error.code === '23503') throw new ConviteSumiu();
      throw error;
    }
    return paraResposta(data as LinhaResposta);
  },

  async listarReacoes() {
    const { data, error } = await banco.from('reacoes').select('alvo_id, autor_id, emoji');
    if (error) throw error;
    return (data as { alvo_id: string; autor_id: string; emoji: string }[]).map((l) => ({
      alvoId: l.alvo_id,
      autorId: l.autor_id,
      emoji: l.emoji,
    }));
  },

  async alternarReacao(r) {
    const { data, error } = await banco
      .from('reacoes')
      .delete()
      .eq('alvo_id', r.alvoId)
      .eq('autor_id', r.autorId)
      .eq('emoji', r.emoji)
      .select('emoji');
    if (error) throw error;
    if ((data?.length ?? 0) > 0) return false;
    const { error: erroInsercao } = await banco
      .from('reacoes')
      .upsert({ alvo_id: r.alvoId, autor_id: r.autorId, emoji: r.emoji }, { onConflict: 'alvo_id,autor_id,emoji' });
    if (erroInsercao) throw erroInsercao;
    return true;
  },

  async listarPerguntas() {
    const { data, error } = await banco.from('perguntas').select(COLUNAS_PERGUNTA);
    if (error) throw error;
    return (data as LinhaPergunta[]).map(paraPergunta);
  },

  async criarPergunta(alvoId, autorId, texto, criadoEm) {
    const { data, error } = await banco
      .from('perguntas')
      .insert({ alvo_id: alvoId, autor_id: autorId, texto, criado_em: criadoEm })
      .select(COLUNAS_PERGUNTA)
      .single();
    if (error) throw error;
    return paraPergunta(data as LinhaPergunta);
  },

  async responderPergunta(id, resposta, respondidoEm) {
    const { data, error } = await banco
      .from('perguntas')
      .update({ resposta, respondido_em: respondidoEm })
      .eq('id', id)
      .select(COLUNAS_PERGUNTA)
      .maybeSingle();
    if (error) throw error;
    return data ? paraPergunta(data as LinhaPergunta) : null;
  },

  async removerPergunta(id) {
    const { data, error } = await banco.from('perguntas').delete().eq('id', id).select('id');
    if (error) throw error;
    return (data?.length ?? 0) > 0;
  },

  async listarRecados() {
    const { data, error } = await banco.from('recados').select(COLUNAS_RECADO);
    if (error) throw error;
    return (data as LinhaRecado[]).map(paraRecado);
  },

  async criarRecado(autorId, texto, criadoEm) {
    const { data, error } = await banco
      .from('recados')
      .insert({ autor_id: autorId, texto, criado_em: criadoEm })
      .select(COLUNAS_RECADO)
      .single();
    if (error) throw error;
    return paraRecado(data as LinhaRecado);
  },

  async removerRecado(id) {
    const { data, error } = await banco.from('recados').delete().eq('id', id).select('id');
    if (error) throw error;
    return (data?.length ?? 0) > 0;
  },
};

Deno.serve(criarManipulador(armazem, { origensPermitidas: ORIGENS_PERMITIDAS }));
