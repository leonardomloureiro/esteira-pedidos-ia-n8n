// Nó Code do n8n: "Consolidador Final TMS"
// Cópia fiel do jsCode em n8n/esteira-pedidos.json (gerada a partir dele).
// Para alterar: edite aqui E no nó, ou reimporte o workflow.

// 1. CAPTURA DOS DADOS MASTIGADOS PELOS NÓS ANTERIORES
const dadosGemini = $('Tratamento de dados do Gemini').first().json;
const transportadorJira = $('Filtro de CARD').first().json.clienteLimpo || "NÃO ENCONTRADO";

// Pega o resultado exato do nó de CFOP (já filtrado e perfeito)
const cfopData = $('Checar CFOP').first() ? $('Checar CFOP').first().json : {};
const tipoPedidoTMS = cfopData.TIPO_PEDIDO_TMS || "NÃO ENCONTRADO";

// Pega o resultado exato da nossa nova Regra (agora com o nome limpo!)
const embarqueData = $('Regra Unidade SP').first() ? $('Regra Unidade SP').first().json : {};
const unidadeEmbarqueFinal = embarqueData.UNID_EMBARQUE || "NÃO ENCONTRADO";

// Pega a lista dos clientes autorizados dessa transportadora
const clientesAutorizados = $('Match Transportador - Cliente').all().map(item => item.json);

// Variáveis de controle
let statusFinal = dadosGemini.STATUS_AUDITORIA;
let motivoFinal = dadosGemini.MOTIVO_REVISAO;
let clienteOficialTMS = dadosGemini.CLIENTE || "NÃO ENCONTRADO"; 

// =================================================================
// REGRA 1: MATCH INTELIGENTE DE CLIENTE (VÍNCULO AUTORIZADO)
// =================================================================
let clienteIA = dadosGemini.CLIENTE ? dadosGemini.CLIENTE.toUpperCase().trim() : "";

if (clienteIA && clienteIA !== "NÃO ENCONTRADO") {
    // Busca um match flexível (um nome contém o outro)
    let clienteEncontrado = clientesAutorizados.find(linha => {
        let clientePlanilha = linha.CLIENTE ? linha.CLIENTE.toUpperCase().trim() : "";
        if (!clientePlanilha) return false;
        
        return clienteIA.includes(clientePlanilha) || clientePlanilha.includes(clienteIA);
    });

    if (clienteEncontrado) {
        // MATCH DEU CERTO! Pegamos o nome curto/oficial da planilha para o TMS
        clienteOficialTMS = clienteEncontrado.CLIENTE;
    } else {
        // REJEIÇÃO: O cliente não está na lista
        statusFinal = "FALTA_DADOS";
        motivoFinal = `Rejeitado pelo Bot: O Cliente [${dadosGemini.CLIENTE}] não possui vínculo autorizado com o Transportador [${transportadorJira}] na nossa base.`;
    }
} else {
    statusFinal = "FALTA_DADOS";
    motivoFinal = "Rejeitado pelo Bot: O Gemini não conseguiu identificar o Cliente pagador do frete na nota fiscal.";
}

// =================================================================
// 2. CONSOLIDAÇÃO DO PACOTE FINAL PARA O TMS
// =================================================================
return [{
    json: {
        // VITRINE (correção do defeito de vínculo): o spread vem PRIMEIRO.
        // No original ele vinha por último e sobrescrevia STATUS_AUDITORIA/MOTIVO_REVISAO
        // com os valores antigos, descartando a rejeição de cliente sem vínculo autorizado.
        ...dadosGemini,
        STATUS_AUDITORIA: statusFinal,
        MOTIVO_REVISAO: motivoFinal,
        TRANSPORTADOR_JIRA: transportadorJira,
        CLIENTE_OFICIAL_TMS: clienteOficialTMS,
        TIPO_PEDIDO_TMS: tipoPedidoTMS,
        UNID_EMBARQUE_TMS: unidadeEmbarqueFinal
    }
}];
