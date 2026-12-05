// Nó Code do n8n: "Preparar Dados Pedágio"
// Cópia fiel do jsCode em n8n/esteira-pedidos.json (gerada a partir dele).
// Para alterar: edite aqui E no nó, ou reimporte o workflow.

const dados = $input.all()[0].json;

// Pegamos o Transportador e o Cliente que já estão mapeados
const transportador = dados.TRANSPORTADOR_JIRA ? dados.TRANSPORTADOR_JIRA.toUpperCase().trim() : "";
const cliente = dados.CLIENTE ? dados.CLIENTE.toUpperCase().trim() : "";

let isExcecaoPedagio = false;

// Regra: Se for Gama e o cliente for Nu ou Xi, pula o pedágio
if (transportador === "GAMA") {
  if (cliente === "NU AGROINDUSTRIAL SA" || cliente === "XI COOPERATIVA AGROINDUSTRIAL") {
    isExcecaoPedagio = true;
  }
}

return [{
  json: {
    ...dados,
    pular_rpa_pedagio: isExcecaoPedagio,
    PPT_PEDAGIO: "" // Já deixa a variável criada, vazia por padrão
  }
}];
