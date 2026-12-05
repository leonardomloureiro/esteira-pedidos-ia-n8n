// Nó Code do n8n: "Regra Unidade SP"
// Cópia fiel do jsCode em n8n/esteira-pedidos.json (gerada a partir dele).
// Para alterar: edite aqui E no nó, ou reimporte o workflow.

// 1. Descobre qual é a UF de ORIGEM (Coleta) que o Gemini leu na nota
const ufOrigemIA = $('Tratamento de dados do Gemini').first().json.UF_ORIGEM;
const ufFallback = "SP"; // A nossa regra de ouro

// 2. Pega todas as linhas da transportadora que o Sheets acabou de trazer
const filiais = $input.all().map(item => item.json);

// 3. Tenta encontrar a filial exata do estado da ORIGEM da nota
// (A coluna no sheets chama UF_DESTINO, mas nós comparamos com a UF_ORIGEM do Gemini)
let unidadeEscolhida = filiais.find(linha => linha.UF_DESTINO === ufOrigemIA);

// 4. SE NÃO ENCONTRAR, aplica a regra de ouro e procura por "SP"
if (!unidadeEscolhida) {
    unidadeEscolhida = filiais.find(linha => linha.UF_DESTINO === ufFallback);
}

// 5. Devolve a unidade certa perfeitinha
if (unidadeEscolhida) {
    return [{ json: unidadeEscolhida }];
} else {
    throw new Error(`A transportadora não tem cadastro para o estado ${ufOrigemIA} e nem para ${ufFallback}.`);
}
