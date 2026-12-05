# Riscos e defeitos — o que a auditoria encontrou

A automação original foi auditada nó a nó (export do workflow + código do robô + execuções de
teste). Aqui está a versão de portfólio do registro completo, agrupada por padrão.
Itens de segurança estão detalhados em [`../SEGURANCA.md`](../SEGURANCA.md).

**Status na vitrine:** ✅ corrigido · 📄 documentado (correção depende de decisão de negócio,
de infraestrutura ou de dados reais para validar) · ⏳ aberto.

O padrão que une quase todos: **falham em silêncio**. Nenhum gera exceção nem linha vermelha no
n8n; o sintoma aparece como dado errado na planilha dias depois. O desenho TO BE do processo faz o
oposto — todo erro vira aviso no card. Fechar essa distância é o critério de sucesso.

## 1. Controle anulado ou contornado

| Risco | Status |
|---|---|
| Validação de vínculo cliente↔transportadora calculada e descartada por ordem de spread no objeto de retorno; o aviso "cliente não encontrado" era inalcançável. **Ocorreu com card real.** | ✅ |
| Regra de bloqueio total de transportadora especificada e não aplicada no fluxo. | ✅ `IF` determinístico |
| Nó de teste órfão que cria pedido real no TMS se alguém clicar em *Test step*. | ✅ removido |
| Bloqueios por cliente só dentro do prompt (dependem do modelo obedecer). | 📄 candidatos a `IF` |

## 2. Pareamento de itens e escala

| Risco | Status |
|---|---|
| `.first()` em vez de `.item` (dezenas de ocorrências): dados cruzados entre cards quando houver mais de um por execução. | ✅ `.item` fora dos Code + 1 card por execução |
| `Merge` por posição: se um anexo falhar, o pareamento PDF ↔ classificação desalinha. | 📄 latente com 1 card |
| Tudo que não é "Criação de Pedido" cai no ramo de Atualização de Tarifa (campo de tipo do card, `contains`). | ⏳ |

## 3. Leitura por LLM

| Risco | Status |
|---|---|
| Num card de teste, parte relevante dos identificadores (CNPJ/IE) veio com dígito trocado pelo modelo leve; não se repetiu na execução seguinte. CNPJ/CPF têm dígito verificador: dá para barrar sem consultar nada. | ⏳ próximo passo |
| A chave de acesso e o XML da NF-e eliminam OCR dos campos fiscais; o `Switch` hoje descarta XML. | 📄 plano |
| Modalidade de frete invertida quando a nota imprime a palavra em vez do código. | ⏳ |
| Comprovante de tarifa eleito "nota principal" — a tarifa se perde. | ⏳ |
| Gatilho de `APROVADO` do classificador aceitava nota complementar de forma intermitente. | ⏳ |
| Agente copiando a Inscrição Estadual para o campo do CNPJ da coleta. | ⏳ |
| Prompt do Extrator de tarifa em modo *Fixed* e apontando para nó inexistente: o modelo recebia `{{ }}` literais. | ✅ |
| Prompt do ramo de tarifa lendo dados do nó do outro ramo. | ✅ |

## 4. Dados e bases

| Risco | Status |
|---|---|
| Duplicidade nunca acusava: o Sheets comia zero à esquerda de CNPJ/IE e a comparação não normalizava. Maior impacto financeiro do registro. | ⏳ (normalizar dígitos com padding) |
| Duplicidade tem significado **invertido** entre Criação e Atualização. | 📄 implementações separadas |
| Ordem das linhas decide a unidade de embarque quando há chave repetida na base. | 📄 |
| CFOP fora da base mata o fluxo sem aviso no card. | ⏳ |
| Nome da aba do cliente é **gerado** (maiúsculas do nome lido), não lido de uma fonte: quebra por caixa/acento. | ⏳ |
| IDs de planilha fixos no código, um deles errado — erro acusava a aba, não o documento. | ✅ mapa no `Config` + erro explícito |
| Coluna apagada na planilha de destino quebra o mapeamento do nó (falha visível). | 📄 |
| Tarifa não validada como número (`"."` passava). | ⏳ |
| Ramo de tarifa não compara a tarifa do card com a do comprovante. | ⏳ |

## 5. Robô e infraestrutura

| Risco | Status |
|---|---|
| Endpoint do robô sem autenticação atrás do túnel. | ✅ |
| Vários Chromes em chamadas simultâneas. | ✅ lock |
| XPath acoplado ao HTML de site de terceiro, sem alerta. | ✅ erro explícito (quebra continua possível) |
| `executable_path` / `webdriver_manager` reintroduzidos quebrando o Selenium 4.10+. | ✅ |
| Bypass de verificação TLS no host do n8n. | 📄 `NODE_EXTRA_CA_CERTS` |
| Chave única de IA de plano gratuito, sem alerta: parou tudo em silêncio quando passou a devolver `403`. | 📄 |
| `catch` vazios dentro dos nós Code transformando erro em campo vazio. | ✅ parcial |
| `Switch` sem saída de *fallback* descarta anexo de outro formato. | 📄 |
