// Nó Code do n8n: "Calcular % Adiantamento"
// Cópia fiel do jsCode em n8n/esteira-pedidos.json (gerada a partir dele).
// Para alterar: edite aqui E no nó, ou reimporte o workflow.

// 1. Puxa a tabela de adiantamentos
const tabelaAdiantamentos = $('Buscar Tabela de Adiantamentos').all().map(item => item.json);

// 2. Puxa o nosso "Pacote VIP" completo lá de trás
const dadosConsolidados = $('Consolidador Final TMS').first().json;
const transportadora = dadosConsolidados.TRANSPORTADOR_JIRA ? dadosConsolidados.TRANSPORTADOR_JIRA.toUpperCase().trim() : "";

// 3. Pega o dado que chegou agora do pedágio
const dadosEntrada = $input.first().json;

// 4. Procura o transportador
let valorAdiantamento = 0;
const linhaEncontrada = tabelaAdiantamentos.find(linha => {
    let nomeTabela = linha.CLIENTE ? linha.CLIENTE.toUpperCase().trim() : "";
    
    // Ignora linhas vazias da planilha
    if (nomeTabela === "") return false;
    
    // 🌟 A MUDANÇA ESTÁ AQUI: Busca flexível! 
    // Se "GAMA" estiver dentro de "GAMA TRANSPORTES" (ou vice-versa), ele dá o match!
    return transportadora.includes(nomeTabela) || nomeTabela.includes(transportadora);
});

if (linhaEncontrada) {
    valorAdiantamento = parseFloat(linhaEncontrada.Adiantamento) || 0;
}

// 5. DEVOLVE TUDO! (A mala completa)
return [{
    json: {
        ...dadosConsolidados,               // 🌟 A MÁGICA: Traz Cliente, Cidades, Tarifa, Unidade, tudo!
        "PPT PEDÁGIO": dadosEntrada["PPT PEDÁGIO"] || 0, 
        TRANSPORTADORA: transportadora,     
        ADIANTAMENTO: valorAdiantamento     
    }
}];
