// Nó Code do n8n: "Filtro de CARD1"
// Cópia fiel do jsCode em n8n/esteira-pedidos.json (gerada a partir dele).
// Para alterar: edite aqui E no nó, ou reimporte o workflow.

// Filtro de CARD1 (ramo Atualização de Tarifa) — extrai do card do Jira os campos que a esteira usa.
// Os IDs dos campos personalizados do Jira (customfield_*) variam por instância e NÃO ficam no
// código: vêm do nó Config (JIRA_CAMPO_*, ou n8n Variables com o mesmo nome).
const CFG = $('Config').first().json;
const campoJira = (chave) => {
  const id = String(CFG[chave] || "");
  if (!/^customfield_\d+$/.test(id)) {
    throw new Error(`Campo do Jira não configurado: preencha ${chave} no nó Config (ou n8n Variable) com o ID da sua instância (customfield_<número>).`);
  }
  return id;
};
const CAMPOS = {
  numPedido: campoJira('JIRA_CAMPO_NUM_PEDIDO'),
  cnpj: campoJira('JIRA_CAMPO_CNPJ'),
  coleta: campoJira('JIRA_CAMPO_COLETA'),
  entrega: campoJira('JIRA_CAMPO_ENTREGA'),
  produto: campoJira('JIRA_CAMPO_PRODUTO'),
  observacoes: campoJira('JIRA_CAMPO_OBSERVACOES'),
  tarifa: campoJira('JIRA_CAMPO_TARIFA'),
  temNotaColeta: campoJira('JIRA_CAMPO_TEM_NOTA_COLETA'),
  temCartaCorrecao: campoJira('JIRA_CAMPO_TEM_CARTA_CORRECAO'),
  transportador: campoJira('JIRA_CAMPO_TRANSPORTADOR')
};

for (const item of $input.all()) {
  const fields = item.json.fields || {};
  const pedido = fields[CAMPOS.numPedido] || "";
  const cnpj = fields[CAMPOS.cnpj] || "";
  const coleta = fields[CAMPOS.coleta] || "";
  const entrega = fields[CAMPOS.entrega] || "";
  const produto = fields[CAMPOS.produto] || "";
  const observacoes = fields[CAMPOS.observacoes] || "";
  const tarifa = fields[CAMPOS.tarifa] || "";

  // Perguntas do formulário do card ("Tem nota da fazenda/coleta?", "Tem carta de correção?")
  const temColeta = (fields[CAMPOS.temNotaColeta] && fields[CAMPOS.temNotaColeta].value) ? fields[CAMPOS.temNotaColeta].value : "";
  const temCartaCorrecao = (fields[CAMPOS.temCartaCorrecao] && fields[CAMPOS.temCartaCorrecao].value) ? fields[CAMPOS.temCartaCorrecao].value : "";

  // Transportador: vem como objeto de lista no Jira
  const transportadorObj = fields[CAMPOS.transportador] || {};
  const transportador = transportadorObj.value || "";

  // Remove sufixos societários para usar o nome como chave de busca nas bases
  const regexSufixos = /\s*(LTDA\.?|S\.?A\.?|S\/?A|TRANSPORTES|TRANSP|LOGISTICA)\b/gi;
  const clienteLimpo = transportador.replace(regexSufixos, '').trim();

  // VITRINE: o ID da planilha NÃO entra mais em DadosGerais. Na versão original ele ia
  // para cá e, por tabela, para o texto do prompt enviado ao modelo. O roteamento de
  // planilha ficou só em "Mapear Planilha do Cliente", lendo o mapa do nó Config.
  item.json.DadosGerais = {
    Pedido: pedido,
    CNPJ: cnpj,
    Cliente_Aba_Sheets: clienteLimpo,
    Transportador: transportador,
    Coleta: coleta,
    Entrega: entrega,
    Produto: produto,
    Observacoes: observacoes
  };

  item.json.clienteLimpo = clienteLimpo;

  // Variáveis lidas pelos prompts dos agentes
  item.json.TEM_COLETA = temColeta;
  item.json.TEM_CARTA_CORRECAO = temCartaCorrecao;
  item.json.TARIFA_INFORMADA = tarifa;
}
return $input.all();
