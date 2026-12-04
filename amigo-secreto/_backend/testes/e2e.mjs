// Teste ponta a ponta no navegador (Chrome sem interface) contra o servidor local.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
// PLAYWRIGHT e CHROME permitem apontar para uma instalação já existente; sem eles, usa o pacote "playwright".
const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright");

const BASE = process.env.BASE ?? "http://127.0.0.1:8787/amigo-secreto/";
const CHAVE = process.env.CHAVE ?? "ChaveDoAnfitriaoParaTestes234567";
const FOTOS = new URL("./fotos/", import.meta.url).pathname;
await mkdir(FOTOS, { recursive: true });
const axeFonte = await readFile(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const navegador = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ["--no-sandbox"] } : {});
const problemas = [];
let passos = 0;
const ok = (nome) => { passos++; console.log("  ✓ " + nome); };

async function novoAparelho(opcoes = {}) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo", acceptDownloads: true, ...opcoes });
  const pagina = await contexto.newPage();
  pagina.on("console", (m) => { if (m.type() === "error" && !/status of (401|404|409)/.test(m.text())) problemas.push("console: " + m.text()); });  // 401/404/409 são respostas esperadas da API nos testes de erro
  pagina.on("pageerror", (e) => problemas.push("erro de página: " + e.message));
  return { contexto, pagina };
}
async function semTransbordo(pagina, nome) {
  const medidas = await pagina.evaluate(() => ({ largura: document.documentElement.scrollWidth, janela: window.innerWidth }));
  assert.ok(medidas.largura <= medidas.janela + 1, `${nome}: transbordo horizontal (${medidas.largura} > ${medidas.janela})`);
}
async function acessibilidade(pagina, nome) {
  await pagina.evaluate(axeFonte);
  const r = await pagina.evaluate(() => window.axe.run(document, { resultTypes: ["violations"] }));
  const graves = r.violations.filter((v) => ["serious", "critical"].includes(v.impact));
  for (const v of graves) problemas.push(`axe (${nome}): ${v.id} — ${v.help} [${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}]`);
}
const foto = (pagina, nome, inteira = true) => pagina.screenshot({ path: `${FOTOS}${nome}.png`, fullPage: inteira });

// ---------- 1. Mural vazio ----------
console.log("Mural vazio");
const visita = await novoAparelho();
await visita.pagina.goto(BASE);
await visita.pagina.getByRole("heading", { name: "Mural da família" }).waitFor();
await visita.pagina.getByText("O mural ainda está vazio").waitFor();
assert.equal(await visita.pagina.getByRole("button", { name: /Remover|Criar convite/ }).count(), 0);
ok("mural abre vazio, sem controles de administração");
await visita.pagina.waitForTimeout(600);
await foto(visita.pagina, "01-mural-vazio");
await acessibilidade(visita.pagina, "mural vazio");

// ---------- 2. Oficina do anfitrião ----------
console.log("Oficina do anfitrião");
const anfitriao = await novoAparelho({ permissions: ["clipboard-read", "clipboard-write"] });
const hp = anfitriao.pagina;
await hp.goto(BASE + "#/anfitriao/" + CHAVE);
await hp.getByRole("heading", { name: /Oficina do anfitrião/ }).waitFor();
await hp.getByText("Qualquer pessoa que tiver este link pode criar e remover convites").waitFor();
ok("oficina abre só com o link reservado e mostra o aviso de privacidade");

const campoNome = hp.getByLabel("Nome de quem vai receber");
assert.equal(await campoNome.getAttribute("maxlength"), "60");
for (const nome of ["Tia Bia", "Vovó Lúcia", "Primo Zeca"]) {
  await campoNome.fill(nome);
  await hp.getByRole("button", { name: /Criar convite/ }).click();
  await hp.locator(".convite-nome", { hasText: nome }).waitFor();
}
assert.equal(await hp.locator(".lista-convites .convite").count(), 3);
ok("cria três convites personalizados");

await hp.getByLabel("Nome de quem vai receber").fill("tia bia");
await hp.getByRole("button", { name: /Criar convite/ }).click();
await hp.getByText(/Já existe um convite para “tia bia”/).waitFor();
await hp.getByLabel("Nome de quem vai receber").fill("   ");
await hp.getByRole("button", { name: /Criar convite/ }).click();
await hp.getByText("Escreva o nome da pessoa para criar o convite.").waitFor();
assert.equal(await hp.locator(".lista-convites .convite").count(), 3);
ok("recusa nome repetido e nome vazio com mensagem clara");

const linkBia = await hp.getByLabel("Link do convite de Tia Bia").inputValue();
const linkLucia = await hp.getByLabel("Link do convite de Vovó Lúcia").inputValue();
const linkZeca = await hp.getByLabel("Link do convite de Primo Zeca").inputValue();
assert.match(linkBia, /#\/convite\/[A-Za-z0-9]{22}$/);
assert.notEqual(linkBia, linkLucia);
await hp.locator(".lista-convites .convite", { hasText: "Tia Bia" }).getByRole("button", { name: /Copiar link/ }).click();
assert.equal(await hp.evaluate(() => navigator.clipboard.readText()), linkBia);
ok("cada convite tem um link exclusivo e o botão copia o link certo");
const zap = await hp.locator(".lista-convites .convite", { hasText: "Tia Bia" }).getByRole("link", { name: /WhatsApp/ }).getAttribute("href");
assert.ok(decodeURIComponent(zap).includes(linkBia));
assert.equal(await hp.locator(".selo-espera").count(), 3);
await hp.getByText("Ninguém respondeu ainda (0 de 3).").waitFor();
ok("mostra quem ainda não respondeu (0 de 3)");
await foto(hp, "02-oficina");
await semTransbordo(hp, "oficina");
await acessibilidade(hp, "oficina");

// ---------- 3. Convidado em outro aparelho ----------
console.log("Área do convidado (outro aparelho)");
const bia = await novoAparelho();
const bp = bia.pagina;
await bp.goto(linkBia);
await bp.getByRole("heading", { name: /Olá, Tia Bia!/ }).waitFor();
const textoConvidado = await bp.locator("#app").innerText();
for (const proibido of ["Oficina", "Remover", "Criar convite", "Vovó Lúcia", "Primo Zeca", "mural da família"]) {
  assert.equal(textoConvidado.includes(proibido), false, `área do convidado mostra "${proibido}" antes de salvar`);
}
assert.equal(await bp.locator('#app a[href*="mural"]').count(), 0);
ok("abre a área da pessoa certa, sem administração nem listas alheias antes de salvar");

const esperados = [
  "Chocolate ao leite", "Chocolate amargo", "Chocolate meio amargo", "Chocolate branco",
  "Chocolate com caramelo", "Chocolate com avelã", "Chocolate com amendoim", "Chocolate com frutas", "Chocolate com menta", "Chocolate com licores", "Chocolate com recheio cremoso",
  "Bombons sortidos", "Trufas", "Caixas de bombons", "Barras especiais", "Mini chocolates", "Chocolate quente", "Panetone ou chocotone", "Ovo ou figura de chocolate", "Kinder Ovo com brinquedo",
  "Chocolate artesanal", "Sem açúcar", "Vegano", "Sem lactose", "Sem castanhas", "Gosto de experimentar novidades", "Surpreenda-me!",
];
for (const rotulo of esperados) assert.equal(await bp.getByRole("checkbox", { name: rotulo, exact: true }).count(), 1, `faltou a opção ${rotulo}`);
assert.equal(await bp.getByRole("checkbox").count(), esperados.length);
for (const grupo of ["Tipos de chocolate", "Sabores e combinações", "Formatos e presentes", "Preferências"]) {
  assert.equal(await bp.getByRole("group", { name: new RegExp(grupo) }).count(), 1, `faltou a categoria ${grupo}`);
}
await bp.getByText("Marque só se estiver entre os seus preferidos: ele não é o preferido de todos.").waitFor();
ok("catálogo completo em quatro categorias, com o aviso do chocolate branco");

assert.equal(await bp.getByLabel("Teria alguma específica?").count(), 4);
assert.equal(await bp.getByLabel("Teria alguma específica?").filter({ visible: true }).count(), 0);
const exemplos = { "Chocolate com caramelo": "Ex.: tradicional ou salgado", "Chocolate com frutas": "Ex.: laranja, morango ou damasco", "Chocolate com licores": "Ex.: licor de laranja ou cereja", "Chocolate com recheio cremoso": "Ex.: brigadeiro, doce de leite ou trufa" };
for (const [rotulo, exemplo] of Object.entries(exemplos)) {
  await bp.getByRole("checkbox", { name: rotulo, exact: true }).check();
  const campo = bp.getByPlaceholder(exemplo);
  await campo.waitFor({ state: "visible" });
  assert.equal(await campo.getAttribute("maxlength"), "200");
}
assert.equal(await bp.getByLabel("Teria alguma específica?").filter({ visible: true }).count(), 4);
await bp.getByRole("checkbox", { name: "Chocolate com menta", exact: true }).check();
assert.equal(await bp.getByLabel("Teria alguma específica?").filter({ visible: true }).count(), 4);
ok("“Teria alguma específica?” aparece só nas quatro combinações marcadas, com os exemplos e limite de 200");

await bp.getByPlaceholder("Ex.: tradicional ou salgado").fill("salgado, por favor");
await bp.getByPlaceholder("Ex.: laranja, morango ou damasco").fill("laranja");
await bp.getByPlaceholder("Ex.: licor de laranja ou cereja").fill("cereja (não deve ser salvo)");
await bp.getByRole("checkbox", { name: "Chocolate com licores", exact: true }).uncheck();
await bp.getByPlaceholder("Ex.: licor de laranja ou cereja").waitFor({ state: "hidden" });
await bp.getByRole("checkbox", { name: "Chocolate com recheio cremoso", exact: true }).uncheck();
for (const rotulo of ["Chocolate ao leite", "Chocolate com avelã", "Chocolate com amendoim", "Sem castanhas", "Kinder Ovo com brinquedo"]) {
  await bp.getByRole("checkbox", { name: rotulo, exact: true }).check();
}
for (const rotulo of ["Chocolate com avelã", "Chocolate com amendoim", "Sem castanhas"]) {
  assert.equal(await bp.getByRole("checkbox", { name: rotulo, exact: true }).isChecked(), true);
  assert.equal(await bp.getByRole("checkbox", { name: rotulo, exact: true }).isEnabled(), true);
}
ok("amendoim e avelã continuam livres mesmo com “Sem castanhas” marcado");

const obs = bp.getByLabel("Faltou algo que você gostaria?", { exact: true });
assert.equal(await obs.count(), 1);
assert.equal(await obs.getAttribute("maxlength"), "500");
await obs.fill("Adoro bombom de cereja!\nE um panetone trufado seria um sonho. 🎄");
await bp.getByText("8 escolhidos").waitFor();
await bp.waitForTimeout(400);
await foto(bp, "03-convidado-preenchendo");
await semTransbordo(bp, "convidado");
await acessibilidade(bp, "convidado");
await bp.getByRole("button", { name: /Salvar minha lista/ }).click();
await bp.getByText("Ho ho ho! Lista salva").waitFor();
await bp.getByRole("link", { name: /Ver o mural da família/ }).first().waitFor();
ok("pergunta final exata, limite de 500 e botão de salvar claro; lista salva");
await bp.waitForTimeout(300);
await foto(bp, "04-convidado-salvo", false);

// ---------- 4. Reabrir em outro aparelho e atualizar ----------
console.log("Reabrir e atualizar em outro aparelho");
const celular = await novoAparelho({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const cp = celular.pagina;
await cp.goto(linkBia);
await cp.getByRole("heading", { name: /Olá, Tia Bia!/ }).waitFor();
await cp.getByText("Sua lista está salva e já aparece no mural").waitFor();
const marcados = await cp.getByRole("checkbox", { checked: true }).evaluateAll((nos) => nos.map((n) => n.value));
assert.deepEqual(marcados, ["ao-leite", "caramelo", "avela", "amendoim", "frutas", "menta", "kinder-ovo", "sem-castanhas"]);
assert.equal(await cp.getByPlaceholder("Ex.: tradicional ou salgado").inputValue(), "salgado, por favor");
assert.equal(await cp.getByPlaceholder("Ex.: laranja, morango ou damasco").inputValue(), "laranja");
assert.equal(await cp.getByPlaceholder("Ex.: licor de laranja ou cereja").inputValue(), "");
assert.equal(await cp.getByLabel("Faltou algo que você gostaria?", { exact: true }).inputValue(), "Adoro bombom de cereja!\nE um panetone trufado seria um sonho. 🎄");
ok("o mesmo link carrega as escolhas, os detalhes e a observação em outro aparelho");
await semTransbordo(cp, "convidado no celular");
await cp.waitForTimeout(400);
await foto(cp, "05-celular-convidado");
await cp.getByRole("checkbox", { name: "Chocolate com frutas", exact: true }).uncheck();
await cp.getByRole("checkbox", { name: "Surpreenda-me!", exact: true }).check();
await cp.getByRole("button", { name: /Salvar de novo/ }).click();
await cp.getByText("Ho ho ho! Lista salva").waitFor();
ok("a lista pode ser editada e salva de novo");
await cp.waitForTimeout(2900);
await acessibilidade(cp, "convidado no celular");

// ---------- 5. Lista vazia é recusada ----------
const zeca = await novoAparelho();
await zeca.pagina.goto(linkZeca);
await zeca.pagina.getByRole("button", { name: /Salvar minha lista/ }).click();
await zeca.pagina.getByText("Marque pelo menos um chocolate ou escreva uma observação antes de salvar.").waitFor();
await zeca.pagina.getByLabel("Faltou algo que você gostaria?", { exact: true }).fill("Qualquer chocolate me faz feliz!");
await zeca.pagina.getByRole("button", { name: /Salvar minha lista/ }).click();
await zeca.pagina.getByText("Ho ho ho! Lista salva").waitFor();
ok("lista vazia é recusada; só a observação já vale como resposta");

// ---------- 6. Mural com respostas ----------
console.log("Mural com respostas");
await visita.pagina.getByRole("button", { name: /Atualizar o mural/ }).click();
await visita.pagina.locator(".etq-nome", { hasText: "Tia Bia" }).waitFor();
const cartoes = await visita.pagina.locator(".varal .etq-nome").allInnerTexts();
assert.deepEqual(cartoes, ["Primo Zeca", "Tia Bia"]);
const cartaoBia = visita.pagina.locator(".etiqueta", { hasText: "Tia Bia" });
const textoBia = await cartaoBia.innerText();
for (const trecho of ["Chocolate ao leite", "Chocolate com caramelo", "Teria alguma específica? salgado, por favor", "Chocolate com avelã", "Chocolate com amendoim", "Chocolate com menta", "Kinder Ovo com brinquedo", "Sem castanhas", "Surpreenda-me!", "Faltou algo que você gostaria?", "Adoro bombom de cereja!", "panetone trufado", "Atualizada em"]) {
  assert.ok(textoBia.includes(trecho), `mural sem "${trecho}"`);
}
assert.equal(textoBia.includes("Chocolate com frutas"), false);
assert.equal(textoBia.includes("laranja"), false, "detalhe de opção desmarcada não aparece");
assert.match(textoBia, /Atualizada em \d{2}\/\d{2} às \d{2}:\d{2}/);
const htmlMural = await visita.pagina.evaluate(() => document.querySelector("#app").outerHTML + "\n" + document.body.innerText);
for (const reservado of [linkBia.split("/").pop(), linkLucia.split("/").pop(), linkZeca.split("/").pop(), CHAVE, "Vovó Lúcia", "anfitriao/"]) {
  assert.equal(htmlMural.includes(reservado), false, `mural expõe: ${reservado}`);
}
assert.equal(await visita.pagina.getByRole("button", { name: /Remover|Criar convite|Baixar/ }).count(), 0);
ok("mural mostra só as listas salvas, com detalhes, observação e data; nada reservado");
await visita.pagina.waitForTimeout(500);
await foto(visita.pagina, "06-mural");
await semTransbordo(visita.pagina, "mural");
await acessibilidade(visita.pagina, "mural");

await cp.getByRole("link", { name: /Ver o mural da família/ }).first().click();
await cp.locator(".etq-nome", { hasText: "Tia Bia" }).waitFor();
await cp.getByRole("link", { name: /Minha lista/ }).waitFor();
await cp.getByText("Você está no mural como").waitFor();
await semTransbordo(cp, "mural no celular");
await cp.waitForTimeout(400);
await foto(cp, "07-celular-mural");

// ---------- 6b. Interação ----------
console.log("Interação: reações, perguntas anônimas e recados");
const zp = zeca.pagina;
await zp.goto(BASE + "#/mural");
await zp.getByText("Você está no mural como").waitFor();
assert.equal(await zp.locator(".identidade strong").innerText(), "Primo Zeca");
const etqBiaZeca = zp.locator(".etiqueta", { hasText: "Tia Bia" });
const etqZecaZeca = zp.locator(".etiqueta", { hasText: "Primo Zeca" });
assert.equal(await etqZecaZeca.locator("button.reacao").count(), 0, "não reage à própria lista");
await etqZecaZeca.getByText("Esta é a sua lista.").waitFor();
const choco = etqBiaZeca.getByRole("button", { name: /^Chocolate!: 0 reações/ });
await choco.click();
await etqBiaZeca.getByRole("button", { name: "Chocolate!: 1 reação" }).waitFor();
assert.equal(await etqBiaZeca.getByRole("button", { name: "Chocolate!: 1 reação" }).getAttribute("aria-pressed"), "true");
await etqBiaZeca.getByRole("button", { name: "Que delícia: 0 reações" }).click();
await etqBiaZeca.getByRole("button", { name: "Que delícia: 1 reação" }).click();
await etqBiaZeca.getByRole("button", { name: "Que delícia: 0 reações" }).waitFor();
ok("reações ligam e desligam, com contagem; ninguém reage à própria lista");

await etqBiaZeca.getByRole("button", { name: /Fazer uma pergunta anônima/ }).click();
const campoPergunta = etqBiaZeca.getByLabel("Sua pergunta para Tia Bia");
assert.equal(await campoPergunta.getAttribute("maxlength"), "240");
await etqBiaZeca.getByRole("button", { name: "Enviar pergunta" }).click();
await etqBiaZeca.getByText("Escreva a pergunta antes de enviar.").waitFor();
await campoPergunta.fill("Prefere Lacta ou Nestlé?");
await etqBiaZeca.getByRole("button", { name: "Enviar pergunta" }).click();
await etqBiaZeca.getByText(/Pergunta enviada em segredo!/).waitFor();
ok("pergunta anônima é enviada pela etiqueta");

await zp.getByLabel("Deixe um recado para a família").fill("Feliz Natal, família! 🎄\nQuem leva a rabanada?");
await zp.getByRole("button", { name: /Enviar recado/ }).click();
await zp.locator(".bilhete", { hasText: "Quem leva a rabanada?" }).waitFor();
assert.equal(await zp.locator(".bilhete").first().locator("strong").innerText(), "Primo Zeca");
ok("recado é publicado no quadro com o nome de quem escreveu");

// Vovó Lúcia ainda não salvou, mas já pode reagir e deixar recado
const lucia = await novoAparelho();
await lucia.pagina.goto(linkLucia);
await lucia.pagina.getByRole("heading", { name: /Olá, Vovó Lúcia!/ }).waitFor();
await lucia.pagina.goto(BASE + "#/mural");
await lucia.pagina.getByRole("link", { name: /Preencher minha lista/ }).waitFor();
await lucia.pagina.locator(".etiqueta", { hasText: "Tia Bia" }).getByRole("button", { name: "Eu também amo: 0 reações" }).click();
await lucia.pagina.locator(".etiqueta", { hasText: "Tia Bia" }).getByRole("button", { name: "Eu também amo: 1 reação" }).waitFor();
ok("quem ainda não salvou a lista já interage, e o mural oferece preencher a lista");

// Tia Bia responde pelo celular
await cp.goto(BASE + "#/mural");
await cp.getByRole("button", { name: /Atualizar o mural/ }).click();
await cp.getByRole("link", { name: /1 pergunta anônima para você responder/ }).click();
await cp.getByText("Você tem 1 pergunta anônima esperando resposta.").waitFor();
await cp.getByRole("button", { name: "Responder agora" }).click();
const secaoPerg = cp.locator(".minhas-perguntas");
await secaoPerg.getByText("Prefere Lacta ou Nestlé?").waitFor();
assert.equal((await secaoPerg.innerText()).includes("Zeca"), false, "a dona não vê quem perguntou");
await secaoPerg.getByLabel("Sua resposta").fill("Lacta, sempre! 💜");
await secaoPerg.getByRole("button", { name: "Responder" }).click();
await secaoPerg.getByText("✅ Respondida, aparece no mural").waitFor();
await cp.waitForTimeout(400);
await foto(cp, "11-celular-pergunta-respondida");
await semTransbordo(cp, "perguntas no celular");
ok("a dona da lista vê o aviso, responde pelo próprio convite e não sabe quem perguntou");

await visita.pagina.getByRole("button", { name: /Atualizar o mural/ }).click();
const etqBiaVisita = visita.pagina.locator(".etiqueta", { hasText: "Tia Bia" });
await etqBiaVisita.getByText("Lacta, sempre! 💜").waitFor();
assert.equal((await etqBiaVisita.innerText()).includes("Zeca"), false, "o mural não revela quem perguntou");
assert.equal(await etqBiaVisita.locator("button.reacao").count(), 0, "visitante sem convite só vê as reações");
assert.equal(await etqBiaVisita.locator("span.reacao").count(), 4);
assert.equal(await visita.pagina.getByRole("button", { name: /Fazer uma pergunta/ }).count(), 0);
assert.equal(await visita.pagina.getByLabel("Deixe um recado para a família").count(), 0);
await visita.pagina.locator(".bilhete", { hasText: "rabanada" }).waitFor();
assert.equal(await visita.pagina.locator(".bilhete .link-discreto").count(), 0);
ok("no mural aparecem pergunta e resposta sem autoria; visitante sem convite só lê");
await visita.pagina.waitForTimeout(500);
await foto(visita.pagina, "12-mural-interativo");
await acessibilidade(visita.pagina, "mural interativo");
await acessibilidade(zp, "mural com identidade");
await semTransbordo(zp, "mural com identidade");

// oficina: autoria visível só para o anfitrião, moderação e WhatsApp
await hp.getByRole("button", { name: "🔄 Atualizar" }).click();
await hp.getByText("De Primo Zeca para Tia Bia", { exact: false }).waitFor();
const anuncio = decodeURIComponent((await hp.getByRole("link", { name: /Anunciar no grupo/ }).getAttribute("href")).split("text=")[1]);
assert.ok(anuncio.includes("#/mural") && anuncio.includes("perguntas anônimas"));
const lembra = decodeURIComponent((await hp.getByRole("link", { name: /Lembrar quem falta/ }).getAttribute("href")).split("text=")[1]);
assert.ok(lembra.includes("Vovó Lúcia") && !lembra.includes("Tia Bia"));
ok("oficina mostra quem perguntou e tem os botões de anúncio e lembrete para o grupo");
await foto(hp, "13-oficina-moderacao");

await zp.getByLabel("Deixe um recado para a família").fill("recado para apagar");
await zp.getByRole("button", { name: /Enviar recado/ }).click();
const paraApagar = zp.locator(".bilhete", { hasText: "recado para apagar" });
await paraApagar.getByRole("button", { name: "Apagar" }).click();
await paraApagar.getByRole("button", { name: "Sim, apagar" }).click();
await paraApagar.waitFor({ state: "detached" });
ok("quem escreveu o recado pode apagar o próprio recado");

await hp.getByRole("button", { name: "🔄 Atualizar" }).click();
const modRecado = hp.locator(".convite", { hasText: "Quem leva a rabanada?" });
await modRecado.getByRole("button", { name: /Apagar/ }).click();
await modRecado.getByRole("button", { name: "Sim, apagar" }).click();
await modRecado.waitFor({ state: "detached" });
await visita.pagina.getByRole("button", { name: /Atualizar o mural/ }).click();
await visita.pagina.getByText("Nenhum recado ainda.").waitFor();
ok("o anfitrião apaga recados e o mural reflete");

await zp.getByRole("button", { name: "Não sou eu" }).click();
await zp.getByText(/Recebeu um convite\? Abra uma vez o link/).waitFor();
assert.equal(await zp.locator("button.reacao").count(), 0);
ok("“Não sou eu” faz o aparelho esquecer o convite");

// ---------- 7. Oficina: situação, respostas e exportação ----------
console.log("Oficina: respostas e exportação");
await hp.getByRole("button", { name: "🔄 Atualizar" }).click();
await hp.getByText("2 de 3 já responderam.").waitFor();
assert.equal(await hp.locator(".lista-convites .convite", { hasText: "Tia Bia" }).locator(".selo-ok").count(), 1);
assert.equal(await hp.locator(".lista-convites .convite", { hasText: "Vovó Lúcia" }).locator(".selo-espera").count(), 1);
assert.deepEqual(await hp.locator(".cartoes .etq-nome").allInnerTexts(), ["Primo Zeca", "Tia Bia"]);
ok("oficina mostra quem respondeu, quem falta e as respostas da família");
const [baixado] = await Promise.all([hp.waitForEvent("download"), hp.getByRole("button", { name: /Baixar respostas/ }).click()]);
assert.match(baixado.suggestedFilename(), /^amigo-secreto-chocolates-\d{4}-\d{2}-\d{2}\.md$/);
const md = await readFile(await baixado.path(), "utf8");
for (const trecho of ["**Perguntas anônimas**", "- Pergunta: Prefere Lacta ou Nestlé?", "  Resposta: Lacta, sempre! 💜", "Reações: 🍫 1, 🤝 1", "# 🎄 Amigo Secreto de Chocolate", "**2 de 3** convidados responderam.", "### Tia Bia", "- Chocolate com caramelo (Teria alguma específica? salgado, por favor)", "- Chocolate com amendoim", "- Surpreenda-me!", "**Faltou algo que você gostaria?**", "> Adoro bombom de cereja!", "> E um panetone trufado seria um sonho. 🎄", "### Primo Zeca", "> Qualquer chocolate me faz feliz!", "## Convites", "| Vovó Lúcia | Ainda não respondeu | — |", "| Tia Bia | Respondeu |"]) {
  assert.ok(md.includes(trecho), `exportação sem "${trecho}"`);
}
assert.equal(md.includes("laranja"), false);
assert.equal(md.includes(linkBia.split("/").pop()), false);
ok("exportação Markdown traz participantes, escolhas, detalhes, observações e situação dos convites");
await hp.waitForTimeout(2800);
await foto(hp, "08-oficina-com-respostas");
await acessibilidade(hp, "oficina com respostas");

const celAnfitriao = await novoAparelho({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await celAnfitriao.pagina.goto(BASE + "#/anfitriao/" + CHAVE);
await celAnfitriao.pagina.getByText("2 de 3 já responderam.").waitFor();
await semTransbordo(celAnfitriao.pagina, "oficina no celular");
await celAnfitriao.pagina.waitForTimeout(400);
await foto(celAnfitriao.pagina, "09-celular-oficina");
ok("o link do anfitrião funciona em outro aparelho");

// ---------- 8. Remover convite ----------
console.log("Remover convite e links inválidos");
await hp.locator(".lista-convites .convite", { hasText: "Tia Bia" }).getByRole("button", { name: /Remover/ }).click();
await hp.getByText(/Remover o convite de Tia Bia e a lista que já foi salva\?/).waitFor();
await hp.getByRole("button", { name: "Cancelar" }).click();
assert.equal(await hp.locator(".lista-convites .convite").count(), 3);
await hp.locator(".lista-convites .convite", { hasText: "Tia Bia" }).getByRole("button", { name: /Remover/ }).click();
await hp.getByRole("button", { name: "Sim, remover" }).click();
await hp.getByText("1 de 2 já respondeu.").waitFor();
assert.equal(await hp.locator(".lista-convites .convite", { hasText: "Tia Bia" }).count(), 0);
assert.deepEqual(await hp.locator(".cartoes .etq-nome").allInnerTexts(), ["Primo Zeca"]);
ok("remover pede confirmação e apaga o convite com a resposta");

await bp.goto(linkBia);
await bp.reload();
await bp.getByRole("heading", { name: "Este convite se perdeu na neve" }).waitFor();
await bp.waitForTimeout(300);
await foto(bp, "10-convite-removido", false);
await bp.getByRole("link", { name: "Voltar ao início" }).click();
await bp.getByRole("heading", { name: "Mural da família" }).waitFor();
assert.deepEqual(await bp.locator(".varal .etq-nome").allInnerTexts(), ["Primo Zeca"]);
assert.equal(await bp.getByRole("link", { name: /Minha lista/ }).count(), 0);
await bp.getByText(/Recebeu um convite\? Abra uma vez o link/).waitFor();
assert.equal(await bp.evaluate(() => localStorage.getItem("amigoSecreto.convite")), null);
ok("convite removido também é esquecido pelo aparelho");
ok("convite removido mostra mensagem clara e leva de volta ao início; a lista sai do mural");

// salvar em um convite que foi removido com o formulário aberto
await cp.goto(linkBia);
await cp.reload();
await cp.getByRole("heading", { name: "Este convite se perdeu na neve" }).waitFor();
ok("quem estava com o convite removido aberto também recebe o aviso");

for (const [hash, titulo] of [
  ["#/convite/abc", "Este convite se perdeu na neve"],
  ["#/convite/NaoExiste23456789abcdef", "Este convite se perdeu na neve"],
  ["#/convite/", "Este convite se perdeu na neve"],
  ["#/anfitriao/ChaveErrada23456789abcdefghjkmn", "Esta chave não abre a oficina"],
  ["#/anfitriao/x", "Esta chave não abre a oficina"],
  ["#/qualquer-coisa", "Este endereço não leva a lugar nenhum"],
  ["#/convite/a/b", "Este endereço não leva a lugar nenhum"],
]) {
  const t = await novoAparelho();
  await t.pagina.goto(BASE + hash);
  await t.pagina.getByRole("heading", { name: titulo }).waitFor();
  assert.equal(await t.pagina.getByRole("link", { name: "Voltar ao início" }).count(), 1);
  assert.equal(await t.pagina.getByRole("button", { name: /Remover|Criar convite/ }).count(), 0);
  await t.contexto.close();
}
ok("links inválidos ou inexistentes mostram mensagem clara com “Voltar ao início”");

// ---------- 9. Texto malicioso não vira marcação ----------
await hp.getByLabel("Nome de quem vai receber").fill('<img src=x onerror="window.__xss=1"> Zé');
await hp.getByRole("button", { name: /Criar convite/ }).click();
await hp.locator(".convite-nome", { hasText: "<img src=x" }).waitFor();
const linkXss = await hp.locator(".lista-convites .convite", { hasText: "<img src=x" }).locator(".convite-link").inputValue();
const x = await novoAparelho();
await x.pagina.goto(linkXss);
await x.pagina.getByLabel("Faltou algo que você gostaria?", { exact: true }).fill('<script>window.__xss=1</script><b>negrito</b>');
await x.pagina.getByRole("button", { name: /Salvar minha lista/ }).click();
await x.pagina.getByText("Ho ho ho! Lista salva").waitFor();
await x.pagina.goto(BASE + "#/mural");
await x.pagina.locator(".recado-texto", { hasText: "<script>" }).waitFor();
assert.equal(await x.pagina.evaluate(() => window.__xss), undefined);
assert.equal(await hp.evaluate(() => window.__xss), undefined);
assert.equal(await x.pagina.locator(".etiqueta b, .etiqueta img, .etiqueta script").count(), 0);
ok("nomes e observações com HTML aparecem como texto, sem executar nada");

// ---------- 10. Sem animação ----------
const calmo = await novoAparelho({ reducedMotion: "reduce" });
await calmo.pagina.goto(BASE);
await calmo.pagina.getByRole("heading", { name: "Mural da família" }).waitFor();
assert.equal(await calmo.pagina.locator(".neve").isVisible(), false);
assert.equal(await calmo.pagina.locator("#alternar-animacao").isVisible(), false);
await visita.pagina.getByRole("button", { name: /Pausar animações/ }).click();
assert.equal(await visita.pagina.locator(".neve").isVisible(), false);
await visita.pagina.getByRole("button", { name: /Ligar animações/ }).waitFor();
ok("respeita “reduzir movimento” e tem botão para pausar as animações");

await navegador.close();
if (problemas.length) {
  console.log("\nPROBLEMAS:");
  for (const p of [...new Set(problemas)]) console.log("  ✗ " + p);
  process.exit(1);
}
console.log(`\n${passos} verificações passaram, sem erros no console.`);
