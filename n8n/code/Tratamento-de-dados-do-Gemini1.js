// Nó Code do n8n: "Tratamento de dados do Gemini1"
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
  FRETE_POR_CONTA: "NÃO ENCONTRADO"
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
  nomeClienteJira = $('Filtro de CARD1').first().json.DadosGerais.Cliente || $('Filtro de CARD1').first().json.DadosGerais.Cliente_Aba_Sheets || "";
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
  let notasValidas = notasAprovadas.filter(doc => doc.CFOP && doc.CFOP !== "NÃO ENCONTRADO" && doc.CFOP !== "N/A" && doc.CFOP !== "NÃO IDENTIFICADO" && doc.CFOP !== "");
  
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

// 🌟 O GRANDE PULO DO GATO: Fallback Final Inteligente
// Garante que a "Nota Principal" será a que tem mais informações úteis.
// Impede que o Comprovante (que tem poucos dados) roube o lugar da Nota Fiscal!
if (!principal && notasAprovadas.length > 0) {
  principal = notasAprovadas.reduce((prev, current) => {
     let countPrev = Object.values(prev).filter(v => v && v !== "NÃO ENCONTRADO" && v !== "N/A" && v !== "NÃO IDENTIFICADO" && v !== "").length;
     let countCurr = Object.values(current).filter(v => v && v !== "NÃO ENCONTRADO" && v !== "N/A" && v !== "NÃO IDENTIFICADO" && v !== "").length;
     return countCurr > countPrev ? current : prev;
  });
}

// ==========================================
// 4. PREENCHE O OBJETO BASE
// ==========================================
if (principal) {
  consolidado.STATUS_AUDITORIA = "APROVADO"; 
  
  for (let chave in principal) {
    let valor = principal[chave] ? principal[chave].toString().trim() : "";
    
    if (valor && valor !== "NÃO ENCONTRADO" && valor !== "N/A" && valor !== "NÃO IDENTIFICADO" && valor !== "") {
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

        if (valorCarta && valorCarta !== "NÃO ENCONTRADO" && valorCarta !== "N/A" && valorCarta !== "NÃO IDENTIFICADO" && valorCarta !== "" && 
            chave !== "STATUS_AUDITORIA" && chave !== "MOTIVO_REVISAO" && chave !== "COMPLEMENTO") {
            
            if (consolidado[chave] !== valorCarta) {
                consolidado[chave] = valorCarta;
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

  // 🚑 OPERAÇÃO RESGATE: O anexo secundário (Comprovante) é o dono da Tarifa
  let valorTarifaDoc = doc.TARIFA ? doc.TARIFA.toString().trim() : "";
  let temTarifaValida = (valorTarifaDoc && valorTarifaDoc !== "NÃO ENCONTRADO" && valorTarifaDoc !== "N/A" && valorTarifaDoc !== "NÃO IDENTIFICADO" && valorTarifaDoc !== "0" && valorTarifaDoc !== "0,00" && valorTarifaDoc !== "0.00");

  if (temTarifaValida) {
      consolidado.TARIFA = valorTarifaDoc;
  }

  // Descarta o restante se for "Falta_Dados" OU "Carta_Correcao" (já processada no 4.5)
  if (doc.STATUS_AUDITORIA === "FALTA_DADOS" || doc.STATUS_AUDITORIA === "CARTA_CORRECAO") continue; 

  for (let chave in doc) {
    if (chave === "STATUS_AUDITORIA" || chave === "MOTIVO_REVISAO" || chave === "TARIFA") continue;

    let valor = doc[chave] ? doc[chave].toString().trim() : "";
    
    if (valor && valor !== "NÃO ENCONTRADO" && valor !== "N/A" && valor !== "NÃO IDENTIFICADO" && valor !== "") {
       let isZero = (valor === "0" || valor === "0,00" || valor === "0.00" || valor === "0,0" || valor === "0.0");
       if (isZero && consolidado[chave] !== "NÃO ENCONTRADO") continue;

       if (camposColeta.includes(chave)) {
           if (consolidado[chave] === "NÃO ENCONTRADO" || consolidado[chave] === "NÃO IDENTIFICADO" || consolidado[chave] === "") {
               consolidado[chave] = valor;
           }
       } else if (camposEntrega.includes(chave)) {
           if (consolidado[chave] === "NÃO ENCONTRADO" || consolidado[chave] === "NÃO IDENTIFICADO" || consolidado[chave] === "") {
               consolidado[chave] = valor;
           }
       } else {
           if (consolidado[chave] === "NÃO ENCONTRADO" || consolidado[chave] === "NÃO IDENTIFICADO" || consolidado[chave] === "") {
               consolidado[chave] = valor;
           }
       }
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

let semCnpjColeta = (!consolidado.CNPJ_COLETA || consolidado.CNPJ_COLETA === "NÃO ENCONTRADO" || consolidado.CNPJ_COLETA === "NÃO IDENTIFICADO" || consolidado.CNPJ_COLETA === "");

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
            if (d.CNPJ_REM && d.CNPJ_REM !== "NÃO ENCONTRADO" && d.CNPJ_REM !== "N/A" && d.CNPJ_REM !== "NÃO IDENTIFICADO") {
                consolidado.CNPJ_COLETA = d.CNPJ_REM.toString().trim();
            }
            if (d.IE_REM && d.IE_REM !== "NÃO ENCONTRADO" && d.IE_REM !== "N/A" && d.IE_REM !== "NÃO IDENTIFICADO") {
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

// ==========================================
// 8. LIMPEZA DA TARIFA E RESGATE DO JIRA
// ==========================================
if (consolidado.TARIFA && consolidado.TARIFA !== "NÃO ENCONTRADO" && consolidado.TARIFA !== "NÃO IDENTIFICADO") {
  consolidado.TARIFA = consolidado.TARIFA.toString().replace(/[^0-9.,]/g, '').trim();
}

try {
   let transportadoraLimpa = $('Filtro de CARD1').first().json.DadosGerais.Transportador; 
   consolidado.TRANSPORTADOR_JIRA = transportadoraLimpa || "";
} catch(e) {
   consolidado.TRANSPORTADOR_JIRA = "";
}

// 🎯 A MÁGICA ACONTECE AQUI: Forçando a captura do Número do Pedido do Jira
try {
   let cardJiraAtual = $('Puxar Cards do Jira').first().json; 
   let numPedidoJira = cardJiraAtual.fields[$('Config').first().json.JIRA_CAMPO_NUM_PEDIDO] || ""; 
   
   if (numPedidoJira) {
       consolidado.NUM_PEDIDO = numPedidoJira.toString().trim();
   }
} catch(e) {}

// ==========================================
// 9. AUDITORIA FINAL (CONTROLE DE QUALIDADE RÍGOROSO COM TRAVA DE SEGURANÇA)
// ==========================================
if (consolidado.STATUS_AUDITORIA === "APROVADO") {
    let camposAusentes = [];
    
    if (!consolidado.TARIFA || consolidado.TARIFA === "NÃO ENCONTRADO" || consolidado.TARIFA === "N/A" || consolidado.TARIFA === "NÃO IDENTIFICADO" || consolidado.TARIFA === "") {
        camposAusentes.push("Tarifa");
    } else {
        // 🛑 TRAVA DE SEGURANÇA: Converter para decimal e barrar se for > 1000
        let tarifaStr = consolidado.TARIFA.replace(/\./g, '').replace(',', '.');
        let tarifaFloat = parseFloat(tarifaStr);
        
        if (tarifaFloat > 1000) {
            camposAusentes.push(`Tarifa Absurda (R$ ${consolidado.TARIFA}) excede o teto de segurança de R$ 1.000,00`);
        }
    }
    
    if (!consolidado.COLETA || consolidado.COLETA === "NÃO ENCONTRADO" || consolidado.COLETA === "N/A" || consolidado.COLETA === "NÃO IDENTIFICADO" || consolidado.COLETA === "") {
        camposAusentes.push("Nome do Local de Coleta");
    }
    
    if (!consolidado.CNPJ_COLETA || consolidado.CNPJ_COLETA === "NÃO ENCONTRADO" || consolidado.CNPJ_COLETA === "N/A" || consolidado.CNPJ_COLETA === "NÃO IDENTIFICADO" || consolidado.CNPJ_COLETA === "") {
        camposAusentes.push("CNPJ da Coleta");
    }

    if (!consolidado.IE_COLETA || consolidado.IE_COLETA === "NÃO ENCONTRADO" || consolidado.IE_COLETA === "N/A" || consolidado.IE_COLETA === "NÃO IDENTIFICADO" || consolidado.IE_COLETA === "") {
        camposAusentes.push("IE da Coleta");
    }

    if (camposAusentes.length > 0) {
        consolidado.STATUS_AUDITORIA = "FALTA_DADOS";
        consolidado.MOTIVO_REVISAO = "Revisão manual necessária. Problemas encontrados: " + camposAusentes.join(", ");
    }
}

return [{ json: consolidado }];
