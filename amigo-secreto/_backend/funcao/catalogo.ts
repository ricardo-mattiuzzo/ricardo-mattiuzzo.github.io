// Amigo Secreto de Chocolate — catálogo de preferências e limites.
// Para incluir, tirar ou renomear uma opção, edite só este arquivo e publique a função de novo.
// O site desenha o formulário a partir daqui e a API valida as respostas contra a mesma lista.

export const LIMITES = {
  nome: 60,
  detalhe: 200,
  observacao: 500,
  convites: 80,
  corpoBytes: 8 * 1024,
  pergunta: 240,
  resposta: 500,
  recado: 300,
  perguntasPendentesPorAutor: 10,
  recadosPorAutor: 20,
  recadosTotal: 300,
};

// Reações que dá para deixar nas listas do mural.
export const REACOES: { emoji: string; rotulo: string }[] = [
  { emoji: '🍫', rotulo: 'Chocolate!' },
  { emoji: '😋', rotulo: 'Que delícia' },
  { emoji: '🤝', rotulo: 'Eu também amo' },
  { emoji: '🎁', rotulo: 'Anotado!' },
];

export interface OpcaoCatalogo {
  id: string;
  rotulo: string;
  emoji: string;
  dica?: string;
  detalhe?: { exemplo: string };
}

export interface CategoriaCatalogo {
  id: string;
  titulo: string;
  emoji: string;
  opcoes: OpcaoCatalogo[];
}

export const CATALOGO: {
  perguntaDetalhe: string;
  perguntaFinal: string;
  categorias: CategoriaCatalogo[];
} = {
  perguntaDetalhe: 'Teria alguma específica?',
  perguntaFinal: 'Faltou algo que você gostaria?',
  categorias: [
    {
      id: 'tipos',
      titulo: 'Tipos de chocolate',
      emoji: '🍫',
      opcoes: [
        { id: 'ao-leite', rotulo: 'Chocolate ao leite', emoji: '🥛' },
        { id: 'amargo', rotulo: 'Chocolate amargo', emoji: '🍫' },
        { id: 'meio-amargo', rotulo: 'Chocolate meio amargo', emoji: '🤎' },
        {
          id: 'branco',
          rotulo: 'Chocolate branco',
          emoji: '🤍',
          dica: 'Marque só se estiver entre os seus preferidos: ele não é o preferido de todos.',
        },
      ],
    },
    {
      id: 'sabores',
      titulo: 'Sabores e combinações',
      emoji: '🍓',
      opcoes: [
        {
          id: 'caramelo',
          rotulo: 'Chocolate com caramelo',
          emoji: '🍮',
          detalhe: { exemplo: 'tradicional ou salgado' },
        },
        { id: 'avela', rotulo: 'Chocolate com avelã', emoji: '🌰' },
        { id: 'amendoim', rotulo: 'Chocolate com amendoim', emoji: '🥜' },
        {
          id: 'frutas',
          rotulo: 'Chocolate com frutas',
          emoji: '🍓',
          detalhe: { exemplo: 'laranja, morango ou damasco' },
        },
        { id: 'menta', rotulo: 'Chocolate com menta', emoji: '🌿' },
        {
          id: 'licores',
          rotulo: 'Chocolate com licores',
          emoji: '🥃',
          detalhe: { exemplo: 'licor de laranja ou cereja' },
        },
        {
          id: 'recheio-cremoso',
          rotulo: 'Chocolate com recheio cremoso',
          emoji: '🍯',
          detalhe: { exemplo: 'brigadeiro, doce de leite ou trufa' },
        },
      ],
    },
    {
      id: 'formatos',
      titulo: 'Formatos e presentes',
      emoji: '🎁',
      opcoes: [
        { id: 'bombons-sortidos', rotulo: 'Bombons sortidos', emoji: '🍬' },
        { id: 'trufas', rotulo: 'Trufas', emoji: '🟤' },
        { id: 'caixas-de-bombons', rotulo: 'Caixas de bombons', emoji: '🎁' },
        { id: 'barras-especiais', rotulo: 'Barras especiais', emoji: '🍫' },
        { id: 'mini-chocolates', rotulo: 'Mini chocolates', emoji: '🤏' },
        { id: 'chocolate-quente', rotulo: 'Chocolate quente', emoji: '☕' },
        { id: 'panetone-chocotone', rotulo: 'Panetone ou chocotone', emoji: '🍞' },
        { id: 'ovo-ou-figura', rotulo: 'Ovo ou figura de chocolate', emoji: '🥚' },
        { id: 'kinder-ovo', rotulo: 'Kinder Ovo com brinquedo', emoji: '🧸' },
      ],
    },
    {
      id: 'preferencias',
      titulo: 'Preferências',
      emoji: '✨',
      opcoes: [
        { id: 'artesanal', rotulo: 'Chocolate artesanal', emoji: '🧺' },
        { id: 'sem-acucar', rotulo: 'Sem açúcar', emoji: '🍃' },
        { id: 'vegano', rotulo: 'Vegano', emoji: '🌱' },
        { id: 'sem-lactose', rotulo: 'Sem lactose', emoji: '🥥' },
        {
          id: 'sem-castanhas',
          rotulo: 'Sem castanhas',
          emoji: '🙅',
          dica: 'Se for alergia, avise na observação final.',
        },
        { id: 'novidades', rotulo: 'Gosto de experimentar novidades', emoji: '🆕' },
        { id: 'surpreenda-me', rotulo: 'Surpreenda-me!', emoji: '🎉' },
      ],
    },
  ],
};
