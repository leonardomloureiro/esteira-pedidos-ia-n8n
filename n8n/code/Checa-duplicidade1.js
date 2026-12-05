// Nó Code do n8n: "Checa duplicidade1"
// Cópia fiel do jsCode em n8n/esteira-pedidos.json (gerada a partir dele).
// Para alterar: edite aqui E no nó, ou reimporte o workflow.

// Pega os dados originais do nó anterior (Corrigido para .first() e apontando para o Gemini da linha de baixo)
const dadosGeraisGemini = $('Analyze document').first().json;
const linhasExistentes = $input.all();

// 1. TRATAMENTO DO GEMINI
let dadosNovos = dadosGeraisGemini;
if (dadosNovos.content && dadosNovos.content.parts && dadosNovos.content.parts[0].text) {
    try {
        let textoJson = dadosNovos.content.parts[0].text.replace(/```json/g, '').replace(/```/g, '').trim();
        dadosNovos = JSON.parse(textoJson);
    } catch (e) {}
}

// 2. FUNÇÃO DE LIMPEZA: Aceita números puros, ignorando traços e pontos
const limpar = (valor) => {
    return valor ? valor.toString().replace(/\D/g, '') : "";
};

// 3. BUSCA FLEXÍVEL
const buscarValor = (obj, chave) => {
    if (!obj || typeof obj !== 'object') return "";
    const chaves = Object.keys(obj);
    const chaveEncontrada = chaves.find(k => k.toLowerCase().replace(/_/g, ' ') === chave.toLowerCase());
    return chaveEncontrada ? obj[chaveEncontrada] : "";
};

let duplicado = false;
let motivo = "NADA";
let log_detalhado = {};

let numeroLinha = 1;
let melhorPontuacao = -1;
let logDaMelhorLinha = {};
let linhaDaMelhorPontuacao = 0;

const camposNumericos = [
    "CNPJ CLIENTE", "IE CLIENTE", 
    "CNPJ REM", "IE REM", 
    "CNPJ DEST", "IE DEST", 
    "CNPJ COLETA", "IE COLETA", 
    "CNPJ ENTREGA", "IE ENTREGA"
];

const camposTexto = ["MERCADORIA"]; 
const totalCampos = camposNumericos.length + camposTexto.length;

for (const linha of linhasExistentes) {
    numeroLinha++;
    const ex = linha.json;
    
    let acertosDestaLinha = 0;
    let matchTotal = true;
    let logDestaLinha = {};

    // A) Compara os campos numéricos (Ctrl+F com limpeza)
    for (const campo of camposNumericos) {
        const valorPlanilha = ex[campo];
        const valorGemini = buscarValor(dadosNovos, campo);
        
        const limpoP = limpar(valorPlanilha);
        const limpoG = limpar(valorGemini);

        const saoIguais = (limpoP === limpoG);

        logDestaLinha[campo] = {
            planilha: valorPlanilha || "VAZIO",
            gemini: valorGemini || "VAZIO",
            sao_iguais: saoIguais
        };

        if (saoIguais) {
            acertosDestaLinha++;
        } else {
            matchTotal = false;
        }
    }

    // B) Compara os campos de texto 
    for (const campo of camposTexto) {
        const valorPlanilha = (ex[campo] || "").toString().trim().toUpperCase();
        const valorGemini = (buscarValor(dadosNovos, campo) || "").toString().trim().toUpperCase();

        const saoIguais = (valorPlanilha === valorGemini);

        logDestaLinha[campo] = {
            planilha: ex[campo] || "VAZIO",
            gemini: buscarValor(dadosNovos, campo) || "VAZIO",
            sao_iguais: saoIguais
        };

        if (saoIguais) {
            acertosDestaLinha++;
        } else {
            matchTotal = false;
        }
    }

    // C) Salva a linha mais parecida (o melhor "Ctrl+F")
    if (acertosDestaLinha > melhorPontuacao) {
        melhorPontuacao = acertosDestaLinha;
        logDaMelhorLinha = logDestaLinha;
        linhaDaMelhorPontuacao = numeroLinha;
    }

    // D) Verifica se a linha bateu tudo 100%
    if (matchTotal) {
        duplicado = true;
        motivo = `Alerta: Registro idêntico encontrado na linha ${numeroLinha}.`;
        log_detalhado = logDestaLinha; 
        break; 
    }
}

// Se não achou 100% igual, mostra a linha que chegou mais perto
if (!duplicado) {
    motivo = `Nenhuma duplicidade 100% encontrada. A linha mais parecida foi a ${linhaDaMelhorPontuacao} (com ${melhorPontuacao} de ${totalCampos} campos iguais).`;
    log_detalhado = logDaMelhorLinha;
}

return {
    duplicado: duplicado,
    motivo_duplicado: motivo,
    debug_comparacao: log_detalhado,
    ...dadosGeraisGemini 
};
