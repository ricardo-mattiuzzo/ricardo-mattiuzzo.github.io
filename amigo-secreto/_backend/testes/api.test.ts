import { test } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO, criarManipulador, LIMITES, sha256Hex } from "../funcao/core.ts";
import { criarArmazemMemoria } from "./armazem-memoria.ts";

const CHAVE = "ChaveDoAnfitriaoParaTestes234567";
const ORIGEM = "https://ricardo-mattiuzzo.github.io";

async function montar() {
  const armazem = criarArmazemMemoria(await sha256Hex(CHAVE));
  const manipular = criarManipulador(armazem, { origensPermitidas: [ORIGEM] });
  const chamar = async (
    metodo: string,
    rota: string,
    { convite, anfitriao, corpo, origem = ORIGEM, bruto }: {
      convite?: string; anfitriao?: string; corpo?: unknown; origem?: string | null; bruto?: string;
    } = {},
  ) => {
    const headers: Record<string, string> = {};
    if (origem) headers.origin = origem;
    if (convite) headers["x-convite"] = convite;
    if (anfitriao) headers["x-anfitriao"] = anfitriao;
    let body: string | undefined;
    if (bruto !== undefined) body = bruto;
    else if (corpo !== undefined) body = JSON.stringify(corpo);
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await manipular(
      new Request(`https://exemplo.supabase.co/functions/v1/amigo-secreto${rota}`, { method: metodo, headers, body }),
    );
    const tipo = res.headers.get("content-type") ?? "";
    const dados = tipo.includes("json") ? await res.json() : await res.text();
    return { res, status: res.status, dados };
  };
  const criar = async (nome: string) => {
    const r = await chamar("POST", "/anfitriao/convites", { anfitriao: CHAVE, corpo: { nome } });
    assert.equal(r.status, 201, JSON.stringify(r.dados));
    return r.dados.convite as { id: string; token: string; nome: string };
  };
  return { armazem, chamar, criar };
}

test("catálogo traz tudo o que a especificação pede", () => {
  const rotulos = CATALOGO.categorias.flatMap((c) => c.opcoes.map((o) => o.rotulo));
  for (const esperado of [
    "Chocolate ao leite", "Chocolate amargo", "Chocolate meio amargo", "Chocolate branco",
    "Chocolate com caramelo", "Chocolate com avelã", "Chocolate com amendoim", "Chocolate com frutas",
    "Chocolate com menta", "Chocolate com licores", "Chocolate com recheio cremoso",
    "Bombons sortidos", "Trufas", "Caixas de bombons", "Barras especiais", "Mini chocolates",
    "Chocolate quente", "Panetone ou chocotone", "Ovo ou figura de chocolate", "Kinder Ovo com brinquedo",
    "Chocolate artesanal", "Sem açúcar", "Vegano", "Sem lactose", "Sem castanhas",
    "Gosto de experimentar novidades", "Surpreenda-me!",
  ]) assert.ok(rotulos.includes(esperado), `faltou: ${esperado}`);
  const comDetalhe = CATALOGO.categorias.flatMap((c) => c.opcoes).filter((o) => o.detalhe);
  assert.deepEqual(comDetalhe.map((o) => o.id), ["caramelo", "frutas", "licores", "recheio-cremoso"]);
  assert.deepEqual(comDetalhe.map((o) => o.detalhe!.exemplo), [
    "tradicional ou salgado", "laranja, morango ou damasco", "licor de laranja ou cereja", "brigadeiro, doce de leite ou trufa",
  ]);
  assert.equal(CATALOGO.perguntaDetalhe, "Teria alguma específica?");
  assert.equal(CATALOGO.perguntaFinal, "Faltou algo que você gostaria?");
  assert.match(CATALOGO.categorias[0].opcoes.find((o) => o.id === "branco")!.dica!, /preferidos/);
  const ids = CATALOGO.categorias.flatMap((c) => c.opcoes.map((o) => o.id));
  assert.equal(new Set(ids).size, ids.length, "ids repetidos");
});

test("anfitrião: chave errada, ausente ou malformada é recusada", async () => {
  const { chamar } = await montar();
  for (const anfitriao of [undefined, "errada", "x".repeat(32), CHAVE + "a", "../../etc"]) {
    for (const [m, rota] of [["GET", "/anfitriao"], ["POST", "/anfitriao/convites"], ["GET", "/anfitriao/exportar"], ["DELETE", "/anfitriao/convites/00000000-0000-0000-0000-000000000000"]]) {
      const r = await chamar(m, rota, { anfitriao, corpo: m === "POST" ? { nome: "Zé" } : undefined });
      assert.equal(r.status, 401, `${m} ${rota} com ${anfitriao}`);
      assert.equal(r.dados.erro.codigo, "anfitriao_invalido");
    }
  }
});

test("anfitrião: cria, lista e remove convites; nomes validados", async () => {
  const { chamar, criar, armazem } = await montar();
  const ana = await criar("  Ana   Raquel ");
  assert.equal(ana.nome, "Ana Raquel");
  assert.match(ana.token, /^[A-Za-z0-9]{22}$/);
  const beto = await criar("Beto");
  assert.notEqual(ana.token, beto.token);

  // nome com 60 passa, 61 não
  await criar("N".repeat(60));
  let r = await chamar("POST", "/anfitriao/convites", { anfitriao: CHAVE, corpo: { nome: "N".repeat(61) } });
  assert.equal(r.status, 400);
  assert.equal(r.dados.erro.campo, "nome");
  for (const nome of ["", "   ", null, 42, undefined, ["Ana"]]) {
    r = await chamar("POST", "/anfitriao/convites", { anfitriao: CHAVE, corpo: { nome } });
    assert.equal(r.status, 400, `nome ${JSON.stringify(nome)}`);
  }
  // duplicado (sem diferenciar maiúsculas)
  r = await chamar("POST", "/anfitriao/convites", { anfitriao: CHAVE, corpo: { nome: "ana raquel" } });
  assert.equal(r.status, 409);
  assert.equal(r.dados.erro.codigo, "nome_duplicado");
  // JSON quebrado e corpo gigante
  r = await chamar("POST", "/anfitriao/convites", { anfitriao: CHAVE, bruto: "{nome:" });
  assert.equal(r.status, 400);
  r = await chamar("POST", "/anfitriao/convites", { anfitriao: CHAVE, bruto: JSON.stringify({ nome: "a", lixo: "x".repeat(9000) }) });
  assert.equal(r.status, 413);

  r = await chamar("GET", "/anfitriao", { anfitriao: CHAVE });
  assert.equal(r.status, 200);
  assert.equal(r.dados.convites.length, 3);
  assert.ok(r.dados.convites.every((c: { respondeu: boolean }) => c.respondeu === false));
  assert.deepEqual(r.dados.listas, []);

  // remover
  r = await chamar("DELETE", `/anfitriao/convites/${beto.id}`, { anfitriao: CHAVE });
  assert.equal(r.status, 200);
  r = await chamar("DELETE", `/anfitriao/convites/${beto.id}`, { anfitriao: CHAVE });
  assert.equal(r.status, 404);
  r = await chamar("DELETE", `/anfitriao/convites/nao-e-uuid`, { anfitriao: CHAVE });
  assert.equal(r.status, 404);
  assert.equal(armazem.convites.length, 2);
  // convite removido deixa de abrir
  r = await chamar("GET", "/convite", { convite: beto.token });
  assert.equal(r.status, 404);
});

test("anfitrião: limite de convites", async () => {
  const { chamar, criar } = await montar();
  for (let i = 0; i < LIMITES.convites; i++) await criar(`Pessoa ${i}`);
  const r = await chamar("POST", "/anfitriao/convites", { anfitriao: CHAVE, corpo: { nome: "Mais um" } });
  assert.equal(r.status, 409);
  assert.equal(r.dados.erro.codigo, "limite_convites");
});

test("convidado: abre, salva, reabre e atualiza a lista", async () => {
  const { chamar, criar } = await montar();
  const ana = await criar("Ana");
  let r = await chamar("GET", "/convite", { convite: ana.token });
  assert.equal(r.status, 200);
  assert.equal(r.dados.convite.nome, "Ana");
  assert.equal(r.dados.resposta, null);
  assert.ok(r.dados.catalogo.categorias.length === 4);
  assert.equal(JSON.stringify(r.dados).includes(ana.token), false, "resposta não devolve o token");
  assert.equal("id" in r.dados.convite, false);

  r = await chamar("PUT", "/convite", {
    convite: ana.token,
    corpo: {
      opcoes: ["frutas", "ao-leite", "caramelo", "ao-leite", "amendoim", "avela", "sem-castanhas"],
      detalhes: { caramelo: "  salgado \n por favor ", frutas: "   " },
      observacao: "  Adoro bombom de cereja!\r\n\r\n\r\n\r\nE trufa.  ",
    },
  });
  assert.equal(r.status, 200, JSON.stringify(r.dados));
  // sem duplicados, na ordem do catálogo; amendoim e avelã convivem com "sem castanhas"
  assert.deepEqual(r.dados.resposta.opcoes, ["ao-leite", "caramelo", "avela", "amendoim", "frutas", "sem-castanhas"]);
  assert.deepEqual(r.dados.resposta.detalhes, { caramelo: "salgado por favor" });
  assert.equal(r.dados.resposta.observacao, "Adoro bombom de cereja!\n\nE trufa.");
  const primeira = r.dados.resposta.atualizadoEm;

  r = await chamar("GET", "/convite", { convite: ana.token });
  assert.deepEqual(r.dados.resposta.detalhes, { caramelo: "salgado por favor" });

  await new Promise((ok) => setTimeout(ok, 5));
  r = await chamar("PUT", "/convite", { convite: ana.token, corpo: { opcoes: ["surpreenda-me"] } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.dados.resposta.opcoes, ["surpreenda-me"]);
  assert.deepEqual(r.dados.resposta.detalhes, {});
  assert.equal(r.dados.resposta.observacao, "");
  assert.ok(r.dados.resposta.atualizadoEm > primeira);

  // só observação também vale
  r = await chamar("PUT", "/convite", { convite: ana.token, corpo: { opcoes: [], observacao: "Qualquer um!" } });
  assert.equal(r.status, 200);
});

test("convidado: validações da lista", async () => {
  const { chamar, criar } = await montar();
  const ana = await criar("Ana");
  const salvar = (corpo: unknown) => chamar("PUT", "/convite", { convite: ana.token, corpo });

  const casos: [string, unknown, string | undefined][] = [
    ["vazia", { opcoes: [], observacao: "  " }, undefined],
    ["sem nada", {}, undefined],
    ["opção inexistente", { opcoes: ["ao-leite", "pistache"] }, "opcoes"],
    ["opções não é lista", { opcoes: "ao-leite" }, "opcoes"],
    ["opção não texto", { opcoes: [1] }, "opcoes"],
    ["detalhe em opção sem campo", { opcoes: ["menta"], detalhes: { menta: "forte" } }, "detalhes.menta"],
    ["detalhe em opção inexistente", { opcoes: ["caramelo"], detalhes: { pistache: "x" } }, "detalhes.pistache"],
    ["detalhe sem marcar a opção", { opcoes: ["ao-leite"], detalhes: { caramelo: "salgado" } }, "detalhes.caramelo"],
    ["detalhe não texto", { opcoes: ["caramelo"], detalhes: { caramelo: 5 } }, "detalhes.caramelo"],
    ["detalhe com 201", { opcoes: ["caramelo"], detalhes: { caramelo: "x".repeat(201) } }, "detalhes.caramelo"],
    ["detalhes como lista", { opcoes: ["caramelo"], detalhes: ["salgado"] }, "detalhes"],
    ["observação com 501", { opcoes: ["ao-leite"], observacao: "x".repeat(501) }, "observacao"],
    ["observação não texto", { opcoes: ["ao-leite"], observacao: { a: 1 } }, "observacao"],
    ["corpo lista", ["ao-leite"], undefined],
    ["corpo nulo", null, undefined],
  ];
  for (const [nome, corpo, campo] of casos) {
    const r = await salvar(corpo);
    assert.equal(r.status, 400, `${nome}: ${JSON.stringify(r.dados)}`);
    assert.equal(r.dados.erro.codigo, "dados_invalidos", nome);
    assert.equal(r.dados.erro.campo, campo, nome);
  }
  // nada foi gravado pelas tentativas inválidas
  let r = await chamar("GET", "/convite", { convite: ana.token });
  assert.equal(r.dados.resposta, null);

  // limites exatos passam (200 e 500), inclusive com emoji contando como 1 caractere
  r = await salvar({ opcoes: ["caramelo", "licores"], detalhes: { caramelo: "x".repeat(200), licores: "🍒".repeat(200) }, observacao: "ç".repeat(500) });
  assert.equal(r.status, 200, JSON.stringify(r.dados));
  assert.equal([...r.dados.resposta.detalhes.licores].length, 200);
  assert.equal(r.dados.resposta.observacao.length, 500);
});

test("convite inexistente ou inválido dá erro claro", async () => {
  const { chamar } = await montar();
  for (const convite of [undefined, "abc", "A".repeat(22), "<script>alert(1)</script>", "A".repeat(200)]) {
    for (const m of ["GET", "PUT"]) {
      const r = await chamar(m, "/convite", { convite, corpo: m === "PUT" ? { opcoes: ["ao-leite"] } : undefined });
      assert.equal(r.status, 404, `${m} ${convite}`);
      assert.equal(r.dados.erro.codigo, "convite_nao_encontrado");
      assert.match(r.dados.erro.mensagem, /anfitrião/);
    }
  }
});

test("mural: só listas salvas, sem dados reservados", async () => {
  const { chamar, criar } = await montar();
  const zeca = await criar("Zeca");
  const ana = await criar("Ana");
  await criar("Bia (ainda não respondeu)");
  let r = await chamar("GET", "/mural");
  assert.equal(r.status, 200);
  assert.deepEqual(r.dados.listas, []);

  await chamar("PUT", "/convite", { convite: zeca.token, corpo: { opcoes: ["licores"], detalhes: { licores: "cereja" }, observacao: "Sem pressa" } });
  await chamar("PUT", "/convite", { convite: ana.token, corpo: { opcoes: ["branco", "trufas"] } });
  r = await chamar("GET", "/mural");
  assert.deepEqual(r.dados.listas.map((l: { nome: string }) => l.nome), ["Ana", "Zeca"]);
  const zecaNoMural = r.dados.listas[1];
  assert.deepEqual(Object.keys(zecaNoMural).sort(), ["atualizadoEm", "detalhes", "id", "minhasPendentes", "minhasReacoes", "nome", "observacao", "opcoes", "perguntas", "reacoes"]);
  assert.equal(r.dados.eu, null);
  assert.deepEqual(zecaNoMural.detalhes, { licores: "cereja" });
  const texto = JSON.stringify(r.dados);
  for (const reservado of [zeca.token, ana.token, CHAVE, "Bia"]) {
    assert.equal(texto.includes(reservado), false, `mural vazou: ${reservado}`);
  }
  // o anfitrião vê quem respondeu e quem não
  r = await chamar("GET", "/anfitriao", { anfitriao: CHAVE });
  assert.deepEqual(r.dados.convites.map((c: { nome: string; respondeu: boolean }) => [c.nome, c.respondeu]), [["Ana", true], ["Bia (ainda não respondeu)", false], ["Zeca", true]]);
  assert.equal(r.dados.listas.length, 2);

  // remover o convite tira a lista do mural
  await chamar("DELETE", `/anfitriao/convites/${zeca.id}`, { anfitriao: CHAVE });
  r = await chamar("GET", "/mural");
  assert.deepEqual(r.dados.listas.map((l: { nome: string }) => l.nome), ["Ana"]);
});

test("exportação Markdown", async () => {
  const { chamar, criar } = await montar();
  const ana = await criar("Ana *Negrito* | <b>");
  await criar("Beto");
  await chamar("PUT", "/convite", {
    convite: ana.token,
    corpo: {
      opcoes: ["ao-leite", "caramelo", "frutas", "kinder-ovo", "sem-castanhas"],
      detalhes: { caramelo: "salgado", frutas: "laranja | morango" },
      observacao: "# Título falso\nSegunda linha com _sublinhado_",
    },
  });
  const r = await chamar("GET", "/anfitriao/exportar", { anfitriao: CHAVE });
  assert.equal(r.status, 200);
  assert.match(r.res.headers.get("content-type")!, /text\/markdown/);
  assert.match(r.res.headers.get("content-disposition")!, /amigo-secreto-chocolates-\d{4}-\d{2}-\d{2}\.md/);
  const md = r.dados as string;
  assert.match(md, /^# 🎄 Amigo Secreto de Chocolate/);
  assert.match(md, /\*\*1 de 2\*\* convidados responderam/);
  assert.ok(md.includes("### Ana \\*Negrito\\* \\| \\<b\\>"));
  assert.ok(md.includes("- Chocolate ao leite"));
  assert.ok(md.includes("- Chocolate com caramelo (Teria alguma específica? salgado)"));
  assert.ok(md.includes("- Chocolate com frutas (Teria alguma específica? laranja \\| morango)"));
  assert.ok(md.includes("- Kinder Ovo com brinquedo"));
  assert.ok(md.includes("**Faltou algo que você gostaria?**"));
  assert.ok(md.includes("> \\# Título falso\n> Segunda linha com \\_sublinhado\\_"));
  assert.match(md, /_Atualizado em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}\._/);
  assert.ok(md.includes("## Convites"));
  assert.ok(md.includes("| Beto | Ainda não respondeu | — |"));
  assert.match(md, /\| Ana \\\*Negrito\\\* \\\| \\<b\\> \| Respondeu \| \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2} \|/);
  assert.equal(md.includes(ana.token), false, "exportação não leva links reservados");
});

test("CORS e rotas", async () => {
  const { chamar } = await montar();
  let r = await chamar("OPTIONS", "/convite");
  assert.equal(r.status, 204);
  assert.equal(r.res.headers.get("access-control-allow-origin"), ORIGEM);
  assert.match(r.res.headers.get("access-control-allow-headers")!, /x-convite/);
  r = await chamar("GET", "/mural", { origem: "https://site-qualquer.example" });
  assert.equal(r.status, 200);
  assert.equal(r.res.headers.get("access-control-allow-origin"), null);
  r = await chamar("GET", "/mural", { origem: null });
  assert.equal(r.res.headers.get("access-control-allow-origin"), null);
  assert.equal(r.res.headers.get("cache-control"), "no-store");
  r = await chamar("GET", "/nada");
  assert.equal(r.status, 404);
  r = await chamar("POST", "/mural");
  assert.equal(r.status, 405);
  r = await chamar("DELETE", "/convite");
  assert.equal(r.status, 405);
});

test("interação: reações, perguntas anônimas e recados", async () => {
  const { chamar, criar, armazem } = await montar();
  const ana = await criar("Ana");
  const beto = await criar("Beto");
  const caio = await criar("Caio");
  await chamar("PUT", "/convite", { convite: ana.token, corpo: { opcoes: ["ao-leite"] } });

  // mural com identidade
  let r = await chamar("GET", "/mural", { convite: beto.token });
  assert.deepEqual(r.dados.eu, { id: beto.id, nome: "Beto", salvouLista: false, perguntasNovas: 0 });
  assert.deepEqual(r.dados.listas[0].reacoes, { "🍫": 0, "😋": 0, "🤝": 0, "🎁": 0 });
  assert.equal(r.dados.reacoesDisponiveis.length, 4);
  r = await chamar("GET", "/mural", { convite: "NaoExiste23456789abcdef" });
  assert.equal(r.status, 200);
  assert.equal(r.dados.eu, null);

  // reações: liga, desliga, contagem por pessoa
  const reagir = (quem: string, corpo: unknown) => chamar("POST", "/convite/reacoes", { convite: quem, corpo });
  r = await reagir(beto.token, { alvo: ana.id, emoji: "🍫" });
  assert.equal(r.status, 200);
  assert.equal(r.dados.ligada, true);
  assert.equal(r.dados.reacoes["🍫"], 1);
  await reagir(caio.token, { alvo: ana.id, emoji: "🍫" });
  r = await reagir(beto.token, { alvo: ana.id, emoji: "😋" });
  assert.deepEqual(r.dados.minhasReacoes.sort(), ["😋", "🍫"].sort());
  r = await reagir(beto.token, { alvo: ana.id, emoji: "🍫" });
  assert.equal(r.dados.ligada, false);
  assert.equal(r.dados.reacoes["🍫"], 1);
  for (const [corpo, quem, status] of [
    [{ alvo: ana.id, emoji: "💩" }, beto.token, 400],
    [{ alvo: ana.id, emoji: "🍫" }, ana.token, 400],
    [{ alvo: beto.id, emoji: "🍫" }, caio.token, 404],
    [{ alvo: "x", emoji: "🍫" }, caio.token, 404],
    [{ alvo: ana.id, emoji: "🍫" }, "NaoExiste23456789abcdef", 404],
  ] as [unknown, string, number][]) {
    r = await reagir(quem, corpo);
    assert.equal(r.status, status, JSON.stringify(corpo));
  }

  // perguntas
  const perguntar = (quem: string, corpo: unknown) => chamar("POST", "/convite/perguntas", { convite: quem, corpo });
  r = await perguntar(beto.token, { alvo: ana.id, texto: "  Lacta   ou Nestlé? " });
  assert.equal(r.status, 201);
  const p1 = r.dados.pergunta.id;
  assert.equal(r.dados.pergunta.texto, "Lacta ou Nestlé?");
  assert.equal((await perguntar(beto.token, { alvo: ana.id, texto: "" })).status, 400);
  assert.equal((await perguntar(beto.token, { alvo: ana.id, texto: "x".repeat(241) })).status, 400);
  assert.equal((await perguntar(beto.token, { alvo: ana.id, texto: "x".repeat(240) })).status, 201);
  assert.equal((await perguntar(ana.token, { alvo: ana.id, texto: "oi" })).status, 400);
  assert.equal((await perguntar(beto.token, { alvo: caio.id, texto: "oi" })).status, 404);

  r = await chamar("GET", "/mural", { convite: beto.token });
  assert.equal(r.dados.listas[0].minhasPendentes, 2);
  assert.deepEqual(r.dados.listas[0].perguntas, []);
  r = await chamar("GET", "/mural", { convite: ana.token });
  assert.equal(r.dados.eu.perguntasNovas, 2);

  // a dona vê as perguntas sem saber quem fez
  r = await chamar("GET", "/convite", { convite: ana.token });
  assert.equal(r.dados.perguntas.length, 2);
  assert.equal(JSON.stringify(r.dados).includes("Beto"), false);
  assert.equal(JSON.stringify(r.dados).includes(beto.id), false);
  r = await chamar("GET", "/convite", { convite: beto.token });
  assert.equal(r.dados.perguntas.length, 0);

  // responder: só a dona; vazio e longo são recusados
  assert.equal((await chamar("PUT", `/convite/perguntas/${p1}`, { convite: beto.token, corpo: { resposta: "x" } })).status, 404);
  assert.equal((await chamar("PUT", `/convite/perguntas/${p1}`, { convite: ana.token, corpo: { resposta: "  " } })).status, 400);
  assert.equal((await chamar("PUT", `/convite/perguntas/${p1}`, { convite: ana.token, corpo: { resposta: "x".repeat(501) } })).status, 400);
  r = await chamar("PUT", `/convite/perguntas/${p1}`, { convite: ana.token, corpo: { resposta: "Lacta, sempre!" } });
  assert.equal(r.status, 200);
  assert.equal(r.dados.pergunta.resposta, "Lacta, sempre!");
  r = await chamar("GET", "/mural");
  assert.deepEqual(r.dados.listas[0].perguntas.map((p: { texto: string; resposta: string }) => [p.texto, p.resposta]), [["Lacta ou Nestlé?", "Lacta, sempre!"]]);
  assert.equal(JSON.stringify(r.dados).includes("Beto"), false, "o mural não revela quem perguntou");

  // ignorar (apagar) pergunta pendente
  const p2 = armazem.perguntas.find((p) => !p.resposta)!.id;
  assert.equal((await chamar("DELETE", `/convite/perguntas/${p2}`, { convite: beto.token })).status, 404);
  assert.equal((await chamar("DELETE", `/convite/perguntas/${p2}`, { convite: ana.token })).status, 200);
  assert.equal(armazem.perguntas.length, 1);

  // limite de pendentes por autor
  for (let i = 0; i < 10; i++) assert.equal((await perguntar(caio.token, { alvo: ana.id, texto: `p${i}` })).status, 201);
  r = await perguntar(caio.token, { alvo: ana.id, texto: "mais uma" });
  assert.equal(r.status, 409);

  // recados
  const recado = (quem: string, texto: unknown) => chamar("POST", "/convite/recados", { convite: quem, corpo: { texto } });
  r = await recado(beto.token, "Feliz Natal, família! 🎄\n\nVai ter rabanada?");
  assert.equal(r.status, 201);
  const rec1 = r.dados.recado.id;
  assert.equal(r.dados.recado.texto, "Feliz Natal, família! 🎄\n\nVai ter rabanada?");
  assert.equal((await recado(beto.token, "")).status, 400);
  assert.equal((await recado(beto.token, "x".repeat(301))).status, 400);
  assert.equal((await recado("NaoExiste23456789abcdef", "oi")).status, 404);
  await recado(caio.token, "Eu levo o panetone!");
  r = await chamar("GET", "/mural", { convite: caio.token });
  assert.deepEqual(r.dados.recados.map((x: { nome: string; meu: boolean }) => [x.nome, x.meu]), [["Caio", true], ["Beto", false]]);
  assert.equal((await chamar("DELETE", `/convite/recados/${rec1}`, { convite: caio.token })).status, 404);
  assert.equal((await chamar("DELETE", `/convite/recados/${rec1}`, { convite: beto.token })).status, 200);
  for (let i = 0; i < 20; i++) await recado(beto.token, `r${i}`);
  assert.equal((await recado(beto.token, "demais")).status, 409);

  // anfitrião vê autoria, modera e exporta
  r = await chamar("GET", "/anfitriao", { anfitriao: CHAVE });
  const perg = r.dados.perguntas.find((p: { resposta: string | null }) => p.resposta);
  assert.equal(perg.de, "Beto");
  assert.equal(perg.para, "Ana");
  assert.equal(r.dados.recados.length, 21);
  assert.equal(r.dados.listas[0].reacoes["🍫"], 1);
  const recCaio = r.dados.recados.find((x: { nome: string }) => x.nome === "Caio").id;
  assert.equal((await chamar("DELETE", `/anfitriao/recados/${recCaio}`)).status, 401);
  assert.equal((await chamar("DELETE", `/anfitriao/recados/${recCaio}`, { anfitriao: CHAVE })).status, 200);
  assert.equal((await chamar("DELETE", `/anfitriao/recados/${recCaio}`, { anfitriao: CHAVE })).status, 404);
  assert.equal((await chamar("DELETE", `/anfitriao/perguntas/${perg.id}`, { anfitriao: CHAVE })).status, 200);
  assert.equal((await chamar("DELETE", `/anfitriao/toString/${perg.id}`, { anfitriao: CHAVE })).status, 404);
  await chamar("PUT", `/convite/perguntas/${armazem.perguntas[0].id}`, { convite: ana.token, corpo: { resposta: "Pode ser!" } });
  const md = (await chamar("GET", "/anfitriao/exportar", { anfitriao: CHAVE })).dados as string;
  assert.ok(md.includes("**Perguntas anônimas**"));
  assert.ok(md.includes("  Resposta: Pode ser!"));
  assert.ok(md.includes("Reações: 🍫 1, 😋 1"));
  assert.ok(md.includes("## Recados da família"));
  assert.ok(md.includes("**Beto**,"));
  assert.equal(md.includes("Caio,"), false);

  // remover um convite leva junto o que a pessoa escreveu e recebeu
  await chamar("DELETE", `/anfitriao/convites/${beto.id}`, { anfitriao: CHAVE });
  r = await chamar("GET", "/mural");
  assert.equal(r.dados.recados.length, 0);
  assert.equal(r.dados.listas[0].reacoes["😋"], 0);
});
