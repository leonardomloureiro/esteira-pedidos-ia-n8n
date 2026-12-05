// Nó Code do n8n: "Mapear Planilha do Cliente1"
// Cópia fiel do jsCode em n8n/esteira-pedidos.json (gerada a partir dele).
// Para alterar: edite aqui E no nó, ou reimporte o workflow.

// Mapear Planilha do Cliente1 (ramo Atualização de Tarifa) — escolhe a planilha de controle da transportadora do card
// e a aba do cliente.
//
// VITRINE: na versão original os IDs das planilhas ficavam fixos num dicionário aqui dentro.
// Um ID errado fez o nó do Sheets falhar com "aba não encontrada", acusando a aba quando o
// problema era o documento. Agora o mapa vem do nó "Config" (ou de n8n Variables) e a
// ausência de mapeamento vira erro explícito, com a causa certa.
let transportadora = $json.TRANSPORTADOR_JIRA || $json.TRANSPORTADORA || "";
transportadora = transportadora.trim().toUpperCase();

let nomeCliente = $json.CLIENTE || "";
nomeCliente = nomeCliente.trim().toUpperCase();

let mapaPlanilhas = {};
try {
  mapaPlanilhas = JSON.parse($('Config').first().json.MAPA_PLANILHAS_JSON || "{}");
} catch (e) {
  throw new Error("Config.MAPA_PLANILHAS_JSON não é um JSON válido: " + e.message);
}

// Busca por palavra-chave: "GAMA" casa com "GAMA TRANSPORTES" vindo do Jira
let idEncontrado = "";
for (const chave in mapaPlanilhas) {
  if (transportadora.includes(chave.toUpperCase())) {
    idEncontrado = mapaPlanilhas[chave];
    break;
  }
}

if (!idEncontrado) {
  throw new Error(`Transportadora [${transportadora}] sem planilha configurada em Config.MAPA_PLANILHAS_JSON.`);
}

$json.ID_PLANILHA = idEncontrado;
$json.NOME_ABA = nomeCliente; // a aba da planilha tem o nome do cliente

return $json;
