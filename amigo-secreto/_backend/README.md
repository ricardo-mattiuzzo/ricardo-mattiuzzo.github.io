# Amigo Secreto de Chocolate

Mural da família para o amigo secreto de Natal: cada pessoa recebe um convite individual, marca os
chocolates que gostaria de ganhar e, depois de salvar, a lista aparece no mural.

Esta pasta (`_backend`) não é publicada no site: o GitHub Pages ignora pastas que começam com `_`.

## Endereços

| Área | Endereço |
| --- | --- |
| Mural da família | `https://ricardo-mattiuzzo.github.io/amigo-secreto/` |
| Convite individual | `…/amigo-secreto/#/convite/<código do convite>` |
| Oficina do anfitrião | `…/amigo-secreto/#/anfitriao/<chave do anfitrião>` |

O código do convite e a chave do anfitrião ficam depois do `#`. Essa parte do endereço não é enviada
ao GitHub nem aparece em pré-visualizações de link; ela só é lida pelo navegador, que a manda para a
API em um cabeçalho.

Quem tem o link do anfitrião pode criar e remover convites. Ele não está neste repositório e não deve
ser compartilhado.

## Como funciona

- **Site**: um único `index.html` estático (GitHub Pages), com as fontes em `fontes/` e a imagem de
  pré-visualização `capa.jpg`. Sem login e sem cookies. O navegador guarda só dois lembretes locais: o convite da pessoa (para
  o mural saber quem está reagindo, perguntando ou deixando recado) e a preferência de pausar as
  animações.
- **API**: função de borda `amigo-secreto` no projeto Supabase `amigo-secreto`
  (`xnllfxcqbyfbrysxptbq`, região `sa-east-1`). O código está em `funcao/`.
- **Banco**: Postgres do mesmo projeto, tabelas `convites`, `respostas` e `configuracoes`
  (`banco.sql`), mais `reacoes`, `perguntas` e `recados`. As tabelas têm RLS ligado e nenhuma política: só a função acessa.

### Rotas da API

Base: `https://xnllfxcqbyfbrysxptbq.supabase.co/functions/v1/amigo-secreto`

| Rota | Quem | O que faz |
| --- | --- | --- |
| `GET /mural` | todos | Listas já salvas, por nome |
| `GET /convite` | cabeçalho `x-convite` | Nome do convidado e a lista dele, se houver |
| `PUT /convite` | cabeçalho `x-convite` | Salva ou atualiza a lista |
| `GET /anfitriao` | cabeçalho `x-anfitriao` | Convites, situação e respostas |
| `POST /anfitriao/convites` | cabeçalho `x-anfitriao` | Cria um convite (`{ "nome": "…" }`) |
| `DELETE /anfitriao/convites/<id>` | cabeçalho `x-anfitriao` | Remove o convite e a resposta |
| `GET /anfitriao/exportar` | cabeçalho `x-anfitriao` | Respostas em Markdown |
| `POST /convite/reacoes` | cabeçalho `x-convite` | Liga ou desliga uma reação (`{ "alvo": "<id da lista>", "emoji": "🍫" }`) |
| `POST /convite/perguntas` | cabeçalho `x-convite` | Pergunta anônima para a dona de uma lista (`{ "alvo", "texto" }`) |
| `PUT /convite/perguntas/<id>` | cabeçalho `x-convite` | A dona da lista responde (`{ "resposta" }`) |
| `DELETE /convite/perguntas/<id>` | cabeçalho `x-convite` | A dona da lista apaga a pergunta |
| `POST /convite/recados` | cabeçalho `x-convite` | Recado no quadro do mural (`{ "texto" }`) |
| `DELETE /convite/recados/<id>` | cabeçalho `x-convite` | Quem escreveu apaga o próprio recado |
| `DELETE /anfitriao/perguntas/<id>` e `/anfitriao/recados/<id>` | cabeçalho `x-anfitriao` | Moderação |

`GET /mural` também aceita `x-convite`: com ele, devolve quem é a pessoa, as reações dela e quantas
perguntas ela tem para responder.

### Interação no mural

- **Reações** (🍫 😋 🤝 🎁) nas listas dos outros, uma de cada por pessoa.
- **Perguntas anônimas**: quem pergunta não aparece para a família; a dona da lista responde pelo
  próprio convite e a pergunta respondida aparece na etiqueta. O anfitrião vê a autoria, para moderar.
- **Recados**: quadro de recados com nome, no fim do mural.
- **WhatsApp**: botões que abrem o WhatsApp com a mensagem pronta (anúncio, lembrete, "avisar o
  grupo"). A integração direta com o grupo da família não é possível: a API de grupos da Meta exige
  conta comercial oficial, limita grupos a 8 pessoas e não adota grupos já existentes.
- Para interagir, a pessoa abre o próprio convite uma vez; o aparelho guarda o convite
  (`localStorage`) até ela tocar em "Não sou eu" ou o convite ser removido.

### O que a API valida

- Nome do convite: de 1 a 60 caracteres, sem repetir (maiúsculas e minúsculas não diferenciam).
- Opções: só as que existem no catálogo.
- Detalhe ("Teria alguma específica?"): até 200 caracteres, só para caramelo, frutas, licores e
  recheio cremoso, e só se a opção estiver marcada.
- Observação final: até 500 caracteres.
- Pergunta anônima: até 240 caracteres; resposta: até 500; no máximo 10 perguntas sem resposta por pessoa.
- Recado: até 300 caracteres; até 20 por pessoa e 300 no total.
- Ninguém reage nem pergunta para a própria lista; só listas já salvas recebem reações e perguntas.
- Lista vazia (nenhuma opção e nenhuma observação) é recusada.
- Até 80 convites.

## Manutenção

**Mudar o catálogo**: edite `funcao/catalogo.ts` e publique a função de novo
(`supabase functions deploy amigo-secreto --no-verify-jwt`, ou pelo painel do Supabase). O site
desenha o formulário a partir do que a API devolve, então não é preciso mexer no `index.html`.
Uma opção removida do catálogo deixa de aparecer nas listas já salvas.

**Trocar a chave do anfitrião** (se o link vazar): veja o comentário no fim de `banco.sql`.

**Mudar o endereço do site**: acrescente a nova origem em `ORIGENS_PERMITIDAS` (`funcao/index.ts`),
publique a função e troque o `meta name="api-base"` e o `og:image` no `index.html` se necessário.

**Plano gratuito do Supabase**: projetos sem uso por cerca de uma semana são pausados. Se o site
mostrar "Não deu para falar com o servidor", reative o projeto no painel do Supabase; os dados
continuam lá.

**Depois do Natal**: `delete from public.convites;` apaga convites e respostas. Para tirar tudo do
ar, pause ou exclua o projeto no Supabase e remova a pasta `amigo-secreto` deste repositório.

## Testes

```sh
cd amigo-secreto/_backend/testes
npm install
npx playwright install chromium   # só na primeira vez
npm run api                       # regras da API, com banco em memória
npm run servidor &                # site + API locais em http://127.0.0.1:8787/amigo-secreto/
npm run e2e                       # percorre o site no navegador
```

Os testes usam a mesma lógica da função (`funcao/core.ts`) com um armazém em memória; não tocam no
banco de verdade. Precisam de Node 22.18 ou mais novo, que roda TypeScript direto.

## Créditos

Fontes [Berkshire Swash](https://fonts.google.com/specimen/Berkshire+Swash) e
[Fredoka](https://fonts.google.com/specimen/Fredoka), ambas sob a SIL Open Font License 1.1.
