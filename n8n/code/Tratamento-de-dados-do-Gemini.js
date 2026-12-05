// Nó Code do n8n: "Tratamento de dados do Gemini"
// Cópia fiel do jsCode em n8n/esteira-pedidos.json (gerada a partir dele).
// Para alterar: edite aqui E no nó, ou reimporte o workflow.

// 1. Cria o molde vazio para receber os dados consolidados do card
let consolidado = {
  STATUS_AUDITORIA: "FALTA_DADOS",
  MOTIVO_REVISAO: "",
  CLIENTE: "NÃO ENCONTRADO",
  MUNICIPIO_CLIENTE: "NÃO ENCONTRADO",
  CNPJ_CLIENTE: "NÃO ENCONTRADO",
  IE_CLIENTE: "NÃO ENCONTRADO",
  REMETENTE: "NÃO ENCONTRADO",
  MUNICIPIO_REM: "NÃO ENCONTRADO",
  UF_REM: "NÃO ENCONTRADO",
  CNPJ_REM: "NÃO ENCONTRADO",
  IE_REM: "NÃO ENCONTRADO",
  DESTINATARIO: "NÃO ENCONTRADO",
  MUNICIPIO_DEST: "NÃO ENCONTRADO",
  UF_DEST: "NÃO ENCONTRADO",
  CNPJ_DEST: "NÃO ENCONTRADO",
  IE_DEST: "NÃO ENCONTRADO",
  COLETA: "NÃO ENCONTRADO",
  ORIGEM: "NÃO ENCONTRADO",
  UF_ORIGEM: "NÃO ENCONTRADO",
  CNPJ_COLETA: "NÃO ENCONTRADO",
  IE_COLETA: "NÃO ENCONTRADO",
  ENTREGA: "NÃO ENCONTRADO",
  DESTINO: "NÃO ENCONTRADO",
  UF_DESTINO: "NÃO ENCONTRADO",
  CNPJ_ENTREGA: "NÃO ENCONTRADO",
  IE_ENTREGA: "NÃO ENCONTRADO",
  COMPLEMENTO: "NÃO ENCONTRADO",
  MERCADORIA: "NÃO ENCONTRADO",
  TARIFA: "NÃO ENCONTRADO",
  NUM_PEDIDO: "NÃO ENCONTRADO",
  FRETE_POR_CONTA: "NÃO ENCONTRADO",
  CFOP: "NÃO ENCONTRADO"
};

let docsLidos = [];
let motivosRejeicao = [];

// 2. Extrai e guarda as respostas em JSON
for (const item of $input.all()) {
  let textoBruto = "";
  if (item.json && item.json.content && item.json.content.parts) {
    textoBruto = item.json.content.parts[0].text;
  } else if (item.json && item.json.text) {
    textoBruto = item.json.text;
  } else if (typeof item.json === 'string') {
    textoBruto = item.json;
  }

  if (!textoBruto) continue;
  let textoLimpo = textoBruto.replace(/```json/gi, '').replace(/```/g, '').trim();

  try {
    let objExtraido = JSON.parse(textoLimpo);
    docsLidos.push(objExtraido);
  } catch (erro) {
    motivosRejeicao.push("Falha ao ler anexo: " + erro.message);
  }
}

// ==========================================
// 🛡️ EXTRAÇÃO DE DADOS DA FONTE LIMPA (FILTRO DE CARD)
// ==========================================
// VITRINE: removido o fallback para um nó que não existe ('Puxar Card do Jira'), que só
// "funcionava" porque um catch vazio engolia o erro. Um card por execução => .first() é o card.
const cardJira = $('Puxar Cards do Jira').first().json;

// CNPJ do pagador no card é OPCIONAL: sem JIRA_CAMPO_CNPJ_PAGADOR configurado no Config,
// a eleição da nota principal só pula este critério.
const idCampoPagador = String($('Config').first().json.JIRA_CAMPO_CNPJ_PAGADOR || "");
let cnpjPagadorJira = "";
try {
  if (/^customfield_\d+$/.test(idCampoPagador)) {
    cnpjPagadorJira = cardJira.fields[idCampoPagador] || "";
  }
  cnpjPagadorJira = cnpjPagadorJira.toString().replace(/[^0-9]/g, '');
} catch(e) {}

let nomeClienteJira = "";
try {
  nomeClienteJira = $('Filtro de CARD').first().json.DadosGerais.Cliente || $('Filtro de CARD').first().json.DadosGerais.Cliente_Aba_Sheets || "";
  nomeClienteJira = nomeClienteJira.toUpperCase().trim();
} catch(e) {}

let palavraChaveCliente = nomeClienteJira.split(" ")[0] || "";
if (palavraChaveCliente.length < 3) {
  palavraChaveCliente = "";
}

// ==========================================
// 3. 🎯 ELEGE A NOTA PRINCIPAL (A CASCATA)
// ==========================================
let notasAprovadas = docsLidos.filter(doc => doc.STATUS_AUDITORIA === "APROVADO");
let principal = null;

// 🏆 PRIORIDADE OURO: O Pagador é o REMETENTE
if (cnpjPagadorJira !== "") {
  principal = notasAprovadas.find(doc => {
    let cnpjRem = doc.CNPJ_REM ? doc.CNPJ_REM.toString().replace(/[^0-9]/g, '') : "";
    return cnpjRem === cnpjPagadorJira;
  });
}

// 🥈 PRIORIDADE PRATA: O Pagador é o Destinatário/Cliente
if (!principal && cnpjPagadorJira !== "") {
  principal = notasAprovadas.find(doc => {
    let cnpjCli = doc.CNPJ_CLIENTE ? doc.CNPJ_CLIENTE.toString().replace(/[^0-9]/g, '') : "";
    let cnpjDest = doc.CNPJ_DEST ? doc.CNPJ_DEST.toString().replace(/[^0-9]/g, '') : "";
    return (cnpjCli === cnpjPagadorJira || cnpjDest === cnpjPagadorJira);
  });
}

// 🥉 PRIORIDADE BRONZE: Bate pelo Nome do Cliente
if (!principal && palavraChaveCliente !== "") {
  principal = notasAprovadas.find(doc => {
     let nomeRem = doc.REMETENTE ? doc.REMETENTE.toUpperCase() : "";
     let nomeCli = doc.CLIENTE ? doc.CLIENTE.toUpperCase() : "";
     return nomeRem.includes(palavraChaveCliente) || nomeCli.includes(palavraChaveCliente);
  });
}

// 🛡️ PRIORIDADE AÇO: Filtro Anti-Fazenda Clássico
if (!principal) {
  let notasValidas = notasAprovadas.filter(doc => doc.CFOP && doc.CFOP !== "NÃO ENCONTRADO" && doc.CFOP !== "");

  if (notasValidas.length > 1) {
     principal = notasValidas.find(doc => {
         let nomeRem = doc.REMETENTE ? doc.REMETENTE.toUpperCase() : "";
         return !nomeRem.includes("FAZENDA") && !nomeRem.includes("SITIO") && !nomeRem.includes("ARMAZEM") && !nomeRem.includes("CHACARA");
     });
  }

  if (!principal && notasValidas.length > 0) {
      principal = notasValidas[0];
  }
}

// Fallback Final
if (!principal && notasAprovadas.length > 0) {
  principal = notasAprovadas[0];
}

// ==========================================
// 4. PREENCHE O OBJETO BASE
// ==========================================
if (principal) {
  consolidado.STATUS_AUDITORIA = "APROVADO";

  for (let chave in principal) {
    let valor = principal[chave] ? principal[chave].toString().trim() : "";

    if (valor && valor !== "NÃO ENCONTRADO" && valor !== "") {
       // 🛑 REGRA DE FERRO DA TARIFA: Ignora completamente qualquer tarifa da Nota Principal
       if (chave === "TARIFA") continue;

       consolidado[chave] = valor;
    }
  }
} else {
  consolidado.STATUS_AUDITORIA = "FALTA_DADOS";
  let erros = docsLidos.map(d => d.MOTIVO_REVISAO).filter(m => m && m.trim() !== "");
  consolidado.MOTIVO_REVISAO = erros.length > 0 ? erros.join(" | ") : motivosRejeicao.join(" | ");
}

// Garante que a tarifa comece vazia
consolidado.TARIFA = "NÃO ENCONTRADO";

// ==========================================
// 4.5. 🚨 APLICAÇÃO DA CARTA DE CORREÇÃO (SOBERANA)
// ==========================================
let cartaCorrecao = docsLidos.find(doc => doc.STATUS_AUDITORIA === "CARTA_CORRECAO");

if (cartaCorrecao && consolidado.STATUS_AUDITORIA === "APROVADO") {
    for (let chave in cartaCorrecao) {
        let valorCarta = cartaCorrecao[chave] ? cartaCorrecao[chave].toString().trim() : "";

        // Só processa se o campo da carta tiver algo útil e não for os campos de controle do JSON
        if (valorCarta && valorCarta !== "NÃO ENCONTRADO" && valorCarta !== "" &&
            chave !== "STATUS_AUDITORIA" && chave !== "MOTIVO_REVISAO" && chave !== "COMPLEMENTO") {

            // Se o valor for diferente do que está no consolidado, a carta de correção ESMAGA a informação
            if (consolidado[chave] !== valorCarta) {
                consolidado[chave] = valorCarta;

                // Grava o rastro da auditoria no complemento
                let avisoLogs = `[⚠️ ${chave} alterado via Carta Correção]`;
                if (consolidado.COMPLEMENTO === "NÃO ENCONTRADO" || !consolidado.COMPLEMENTO) {
                    consolidado.COMPLEMENTO = avisoLogs;
                } else if (!consolidado.COMPLEMENTO.includes(avisoLogs)) {
                    consolidado.COMPLEMENTO += ` ${avisoLogs}`;
                }
            }
        }
    }
}

// ==========================================
// 5. BLINDAGEM LOGÍSTICA INTELIGENTE DOS ANEXOS SECUNDÁRIOS
// ==========================================
let camposColeta = ["COLETA", "ORIGEM", "UF_ORIGEM", "CNPJ_COLETA", "IE_COLETA"];
let camposEntrega = ["ENTREGA", "DESTINO", "UF_DESTINO", "CNPJ_ENTREGA", "IE_ENTREGA"];

for (let doc of docsLidos) {
  if (doc === principal) continue;

  // 🚑 OPERAÇÃO RESGATE: O anexo secundário é o dono da Tarifa
  let temTarifaValida = (doc.TARIFA && doc.TARIFA !== "NÃO ENCONTRADO" && doc.TARIFA !== "" && doc.TARIFA !== "0" && doc.TARIFA !== "0,00" && doc.TARIFA !== "0.00");

  if (temTarifaValida) {
      consolidado.TARIFA = doc.TARIFA;
  }

  if (doc.STATUS_AUDITORIA !== "NOTA_COMPLEMENTAR" && doc.STATUS_AUDITORIA !== "COMPROVANTE_TARIFA") continue;

  for (let chave in doc) {
    if (chave === "STATUS_AUDITORIA" || chave === "MOTIVO_REVISAO" || chave === "TARIFA") continue;

    let valor = doc[chave] ? doc[chave].toString().trim() : "";

    if (valor && valor !== "NÃO ENCONTRADO" && valor !== "") {
       let isZero = (valor === "0" || valor === "0,00" || valor === "0.00" || valor === "0,0" || valor === "0.0");
       if (isZero && consolidado[chave] !== "NÃO ENCONTRADO") continue;

       if (camposColeta.includes(chave)) {
           if (consolidado[chave] === "NÃO ENCONTRADO" || consolidado[chave] === "") {
               consolidado[chave] = valor;
           }
       } else if (camposEntrega.includes(chave)) {
           if (consolidado[chave] === "NÃO ENCONTRADO" || consolidado[chave] === "") {
               consolidado[chave] = valor;
           }
       } else {
           if (consolidado[chave] === "NÃO ENCONTRADO" || consolidado[chave] === "") {
               consolidado[chave] = valor;
           }
       }
    }
  }
}

// ==========================================
// 5.5. A COLETA DA NOTA COMPLEMENTAR SOBREPOE A DA PRINCIPAL
// ==========================================
// Regra do prompt do Extrator: "Fallback de Documento Duplo: se houver uma Nota Complementar
// anexada, a coleta DEVE ser extraida dela, IGNORANDO a Principal."
// A secao 5 acima so preenche LACUNA (nao sobrescreve). Como a secao 4 ja copiou a coleta da
// principal, sem este bloco a principal ganha -- o inverso da regra. Ver docs/RISCOS.md.
//
// Os campos de IDENTIDADE sao trocados em BLOCO, de proposito: pegar o CNPJ de um documento e a
// IE de outro montaria um local de coleta que nao existe (e a REGRA ANTI-ROUBO do prompt).
// Os campos de LOCAL sao trocados so quando a complementar os informa, para nao apagar a
// origem que o BOT Rotas Brasil usa no calculo do pedagio.
const camposIdentidadeColeta = ["COLETA", "CNPJ_COLETA", "IE_COLETA"];
const camposLocalColeta = ["ORIGEM", "UF_ORIGEM"];

const temValor = (v) => {
    const t = v ? v.toString().trim() : "";
    return (t !== "" && t !== "NÃO ENCONTRADO" && t !== "N/A");
};

const complementarComColeta = docsLidos.find(d =>
    d !== principal &&
    d.STATUS_AUDITORIA === "NOTA_COMPLEMENTAR" &&
    (temValor(d.CNPJ_COLETA) || temValor(d.COLETA))
);

if (complementarComColeta) {
    for (let chave of camposIdentidadeColeta) {
        consolidado[chave] = temValor(complementarComColeta[chave])
            ? complementarComColeta[chave].toString().trim()
            : "NÃO ENCONTRADO";
    }
    for (let chave of camposLocalColeta) {
        if (temValor(complementarComColeta[chave])) {
            consolidado[chave] = complementarComColeta[chave].toString().trim();
        }
    }
}

// ==========================================
// 6. REPESCAGEM DA FAZENDA (CRUZAMENTO ESTRITO)
// ==========================================
const padroniza = (texto) => {
    if (!texto) return "";
    return texto.toString()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[\r\n\t]/g, " ")
        .replace(/[^A-Z0-9 ]/gi, " ")
        .replace(/\s+/g, " ")
        .toUpperCase()
        .trim();
};

let semCnpjColeta = (!consolidado.CNPJ_COLETA || consolidado.CNPJ_COLETA === "NÃO ENCONTRADO" || consolidado.CNPJ_COLETA === "");

if (semCnpjColeta) {
    let origemMain = padroniza(consolidado.ORIGEM);
    let ufOrigemMain = padroniza(consolidado.UF_ORIGEM);

    for (let d of docsLidos) {
        if (d === principal || d.STATUS_AUDITORIA === "FALTA_DADOS") continue;

        let munRemAux = padroniza(d.MUNICIPIO_REM);
        let ufRemAux = padroniza(d.UF_REM);

        let isMesmaCidade = (origemMain !== "" && munRemAux !== "" && (origemMain.includes(munRemAux) || munRemAux.includes(origemMain)));
        let isMesmoUF = (ufOrigemMain !== "" && ufRemAux !== "" && ufOrigemMain === ufRemAux);

        if (isMesmaCidade && isMesmoUF) {
            if (d.CNPJ_REM && d.CNPJ_REM !== "NÃO ENCONTRADO") {
                consolidado.CNPJ_COLETA = d.CNPJ_REM.toString().trim();
            }
            if (d.IE_REM && d.IE_REM !== "NÃO ENCONTRADO") {
                consolidado.IE_COLETA = d.IE_REM.toString().trim();
            }
            break;
        }
    }
}

// ==========================================
// 7. BLINDAGEM DO CLIENTE (FRETE CIF/FOB)
// ==========================================
if (consolidado.FRETE_POR_CONTA && consolidado.FRETE_POR_CONTA.includes("0")) {
    consolidado.CLIENTE = consolidado.REMETENTE;
    consolidado.CNPJ_CLIENTE = consolidado.CNPJ_REM;
    consolidado.MUNICIPIO_CLIENTE = consolidado.MUNICIPIO_REM;
    consolidado.IE_CLIENTE = consolidado.IE_REM;
}
/* COMENTADO PARA NÃO PUXAR A TRANSPORTADORA PARA O LUGAR DO CLIENTE
else if (consolidado.FRETE_POR_CONTA && consolidado.FRETE_POR_CONTA.includes("1")) {
    consolidado.CLIENTE = consolidado.DESTINATARIO;
    consolidado.CNPJ_CLIENTE = consolidado.CNPJ_DEST;
    consolidado.MUNICIPIO_CLIENTE = consolidado.MUNICIPIO_DEST;
    consolidado.IE_CLIENTE = consolidado.IE_DEST;
}
*/

// ==========================================
// 8. LIMPEZA COMPLETA DA TARIFA E JIRA
// ==========================================
if (consolidado.TARIFA && consolidado.TARIFA !== "NÃO ENCONTRADO") {
  consolidado.TARIFA = consolidado.TARIFA.toString().replace(/[^0-9.,]/g, '').trim();
}

try {
   let transportadoraLimpa = $('Filtro de CARD').first().json.DadosGerais.Transportador;
   consolidado.TRANSPORTADOR_JIRA = transportadoraLimpa || "";
} catch(e) {
   consolidado.TRANSPORTADOR_JIRA = "";
}

// ==========================================
// 8.5. 🔍 VERIFICAÇÃO CRUZADA DA COLETA (ANTI-DOCUMENTO-ERRADO)
// ==========================================
// Quando mais de um anexo informa o documento do local de coleta, os valores TÊM de coincidir.
// Divergência = algum anexo entregou o documento de outra empresa (ex.: o EMITENTE/vendedor
// de uma nota de origem, em vez do local físico de embarque). Ver docs/RISCOS.md.
const normalizarDoc = (v) => {
    if (!v) return "";
    return v.toString().replace(/\D/g, '').replace(/^0+/, '');
};

// ⚖️ EXCEÇÃO OBRIGATÓRIA: a CARTA DE CORREÇÃO é SOBERANA (ver seção 4.5).
// Ela existe justamente para DIVERGIR da nota principal — divergência entre carta e nota não é
// conflito, é a correção funcionando. Se a carta define o documento da coleta, o assunto está
// resolvido e não há o que comparar. Só se comparam entre si os anexos que são FONTE do dado
// (principal e complementares), nunca o documento que CORRIGE.
const cartaDefiniuColeta = !!(cartaCorrecao && normalizarDoc(cartaCorrecao.CNPJ_COLETA) !== "");

// HIERARQUIA DE AUTORIDADE SOBRE O DOCUMENTO DA COLETA
//   nivel 1  CARTA_CORRECAO     -> soberana (secao 4.5)
//   nivel 2  NOTA_COMPLEMENTAR  -> regra "Fallback de Documento Duplo" do prompt do Extrator:
//                                 "se houver Nota Complementar anexada, a coleta DEVE ser
//                                  extraida dela, IGNORANDO a Principal"
//   nivel 3  nota principal     -> so quando nao ha nivel 1 nem 2
//
// Divergencia entre NIVEIS DIFERENTES nao e conflito: e a hierarquia funcionando. A nota
// principal frequentemente cita a retirada no armazem/vendedor, enquanto a complementar traz
// a coleta fisica na fazenda -- as duas leituras estao certas, e a complementar e que vale.
// Por isso a comparacao acontece SOMENTE DENTRO DO MESMO NIVEL.
let nivelAutoridadeColeta = [];
if (!cartaDefiniuColeta) {
    const complementaresComColeta = docsLidos.filter(d =>
        d.STATUS_AUDITORIA === "NOTA_COMPLEMENTAR" && normalizarDoc(d.CNPJ_COLETA) !== ""
    );
    nivelAutoridadeColeta = complementaresComColeta.length > 0
        ? complementaresComColeta
        : docsLidos.filter(d => d.STATUS_AUDITORIA !== "CARTA_CORRECAO");
}

let docsColetaEncontrados = [];
for (let d of nivelAutoridadeColeta) {
    let docColeta = normalizarDoc(d.CNPJ_COLETA);
    if (docColeta !== "" && !docsColetaEncontrados.includes(docColeta)) {
        docsColetaEncontrados.push(docColeta);
    }
}

if (docsColetaEncontrados.length > 1 && consolidado.STATUS_AUDITORIA === "APROVADO") {
    consolidado.STATUS_AUDITORIA = "FALTA_DADOS";
    consolidado.MOTIVO_REVISAO = "Revisão manual necessária. Dois anexos de MESMO nível de autoridade informam documentos DIFERENTES para o local de coleta ("
        + docsColetaEncontrados.join(" x ")
        + "). Confirme qual é o local físico de embarque antes de criar o pedido.";
}

// ==========================================
// 9. AUDITORIA FINAL (CONTROLE DE QUALIDADE RÍGOROSO)
// ==========================================
if (consolidado.STATUS_AUDITORIA === "APROVADO") {
    let camposAusentes = [];

    // 💰 VALIDAÇÃO NUMÉRICA DA TARIFA
    // Presença não basta: a tarifa é valor financeiro e vai direto para o TMS.
    // Antes, qualquer texto com dígito, ponto ou vírgula passava — inclusive um "." solto,
    // resíduo de placeholder de expressão não resolvida.
    // Aceita apenas formato monetário: 155  |  155,00  |  155.00  |  1.500,00  |  1.234.567,89
    const tarifaTexto = String(consolidado.TARIFA).trim();
    const formatoTarifaOk = /^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+([.,]\d{1,2})?$/.test(tarifaTexto);

    let tarifaNum = NaN;
    if (formatoTarifaOk) {
        // remove só os pontos que são separador de milhar (seguidos de exatamente 3 dígitos)
        tarifaNum = parseFloat(
            tarifaTexto.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')
        );
    }

    if (!formatoTarifaOk || !isFinite(tarifaNum) || tarifaNum <= 0) {
        camposAusentes.push('Tarifa inválida ("' + tarifaTexto + '")');
    }

    if (!consolidado.COLETA || consolidado.COLETA === "NÃO ENCONTRADO" || consolidado.COLETA === "N/A" || consolidado.COLETA === "") {
        camposAusentes.push("Nome do Local de Coleta");
    }

    // 🪪 IDENTIFICAÇÃO DO LOCAL DE COLETA
    // Regra: aceita CNPJ/CPF válido OU Inscrição Estadual — é assim que o robô do TMS busca
    // (robô do TMS, fora da vitrine: busca_coleta = cnpj_col if cnpj_col else (ie_col if ie_col else nome)).
    // Antes exigia os DOIS, o que reprovava coleta de pessoa física sem IE (caso legítimo).
    // CNPJ tem 14 dígitos, CPF tem 11. Outra contagem não é documento válido: tipicamente é a
    // Inscrição Estadual copiada para o campo do CNPJ.
    // Não remove zero à esquerda aqui de propósito — CPF pode começar com 0 e a contagem mudaria.
    const soDigitos = (v) => String(v || '').replace(/\D/g, '');
    const docColetaDig = soDigitos(consolidado.CNPJ_COLETA);
    const ieColetaDig = soDigitos(consolidado.IE_COLETA);
    const cnpjColetaOk = (docColetaDig.length === 14 || docColetaDig.length === 11);

    if (docColetaDig !== "" && !cnpjColetaOk) {
        camposAusentes.push('CNPJ/CPF da Coleta inválido ("' + consolidado.CNPJ_COLETA + '" tem ' + docColetaDig.length + ' dígitos; esperado 14 ou 11)');
    }

    if (docColetaDig !== "" && docColetaDig === ieColetaDig) {
        camposAusentes.push("CNPJ_COLETA idêntico à IE_COLETA — a Inscrição Estadual foi copiada para o campo do CNPJ");
    }

    if (!cnpjColetaOk && ieColetaDig === "") {
        camposAusentes.push("Nenhum documento do local de coleta (CNPJ, CPF ou Inscrição Estadual)");
    }

    if (camposAusentes.length > 0) {
        consolidado.STATUS_AUDITORIA = "FALTA_DADOS";
        consolidado.MOTIVO_REVISAO = "Revisão manual necessária. Informações não encontradas: " + camposAusentes.join(", ");
    }
}

return [{ json: consolidado }];
