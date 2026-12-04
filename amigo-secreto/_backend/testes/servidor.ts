// Servidor local de teste: serve o site e a mesma lógica da API com armazém em memória.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { criarManipulador, sha256Hex } from "../funcao/core.ts";
import { criarArmazemMemoria } from "./armazem-memoria.ts";

const PORTA = Number(process.env.PORTA ?? 8787);
const CHAVE = process.env.CHAVE ?? "ChaveDoAnfitriaoParaTestes234567";
const RAIZ = new URL("../../", import.meta.url).pathname;
const ORIGEM = `http://127.0.0.1:${PORTA}`;
const armazem = criarArmazemMemoria(await sha256Hex(CHAVE));
const manipular = criarManipulador(armazem, { origensPermitidas: [ORIGEM] });
const TIPOS: Record<string, string> = { ".html": "text/html; charset=utf-8", ".woff2": "font/woff2", ".png": "image/png", ".md": "text/markdown; charset=utf-8" };

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", ORIGEM);
    if (url.pathname.startsWith("/api/amigo-secreto")) {
      const partes: Buffer[] = [];
      for await (const p of req) partes.push(p as Buffer);
      const corpo = Buffer.concat(partes);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
      const metodo = req.method ?? "GET";
      const resposta = await manipular(new Request(ORIGEM + url.pathname, { method: metodo, headers, body: ["GET", "HEAD", "OPTIONS"].includes(metodo) || corpo.length === 0 ? undefined : corpo }));
      res.writeHead(resposta.status, Object.fromEntries(resposta.headers));
      res.end(Buffer.from(await resposta.arrayBuffer()));
      return;
    }
    let caminho = normalize(url.pathname).replace(/^\/amigo-secreto/, "");
    if (caminho === "" || caminho.endsWith("/")) caminho += "/index.html";
    const arquivo = join(RAIZ, caminho);
    if (!arquivo.startsWith(RAIZ)) { res.writeHead(403).end(); return; }
    let dados = await readFile(arquivo);
    if (arquivo.endsWith("index.html")) {
      dados = Buffer.from(dados.toString("utf8").replace(/(<meta name="api-base" content=")[^"]+/, `$1${ORIGEM}/api/amigo-secreto`));
    }
    res.writeHead(200, { "content-type": TIPOS[extname(arquivo)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(dados);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("não encontrado");
  }
}).listen(PORTA, "127.0.0.1", () => console.log(`pronto em ${ORIGEM}/amigo-secreto/`));
