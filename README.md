# Esteira de Pedidos com IA — n8n + Gemini + RPA

Automação de um processo de back-office logístico: ler os documentos fiscais anexados a um card
do Jira, decidir o que cada documento é, extrair os dados, cruzar com as bases da operação, calcular
o pedágio da rota e criar (ou atualizar) o pedido no TMS — avisando no próprio card quando algo não
fecha.

> **Versão vitrine.** Este repositório é uma cópia **anonimizada** de uma automação real, com as
> falhas de segurança encontradas na auditoria **corrigidas**. Empresas, pessoas, documentos e
> identificadores foram trocados por nomes fictícios (Transportadora Alfa, Cliente Beta…); IDs de
> planilha, URLs e credenciais viraram placeholders. As regras de negócio foram mantidas.
> Detalhes em [`SEGURANCA.md`](SEGURANCA.md).

---

## 1. O problema

A transportadora opera um produto de **crédito para outras transportadoras** (capital de giro). O
lastro desse crédito são os **pedidos de frete**, e cada pedido nasce de um card do Jira aberto pelo
cliente, com anexos: **NF-e** (DANFE em PDF), às vezes notas complementares e cartas de correção, e
um **comprovante da tarifa** (print de conversa ou tabela).

Hoje um assistente faz tudo à mão, card a card:

1. lê as notas e descobre quem é o cliente pagador do frete, de onde a carga sai e para onde vai;
2. confere se o pedido já existe na planilha compartilhada com o cliente (duplicidade);
3. consulta o pedágio da rota num site público e calcula o PPT Pedágio;
4. digita o pedido no TMS, volta na planilha para anotar o número e finaliza o card.

Dois processos usam esse caminho: **Criação de Pedido** e **Atualização de Tarifa**. É trabalho
repetitivo, sujeito a erro de digitação, e cada cliente tem particularidades (onde está o local de
coleta na nota, quais clientes estão bloqueados, qual unidade de embarque usar). Detalhes em
[`docs/NEGOCIO.md`](docs/NEGOCIO.md).

## 2. A solução

| Camada | O que faz |
|---|---|
| **n8n** (orquestrador) | puxa o card, baixa os anexos, roteia por tipo de arquivo, chama os agentes, consulta as bases no Google Sheets, chama os robôs e comenta no Jira |
| **3 agentes de IA (Gemini)**, papéis separados | **Classificador** (o que é este PDF: nota principal, complementar ou carta de correção) → **Extrator de notas** (dados fiscais e logísticos, conforme o tipo) ‖ **Extrator de tarifa** (lê o comprovante em imagem) |
| **Código determinístico** (nós Code) | consolida N documentos num pedido, aplica a hierarquia nota principal × complementar × carta de correção, valida vínculo cliente↔transportadora, checa duplicidade, monta o payload |
| **Robô RPA** (Flask + Selenium) | consulta o pedágio no site público e devolve o PPT Pedágio; na operação original, outros dois robôs escrevem no TMS |
| **Google Sheets** | bases editáveis pela coordenação (CFOP, vínculos, unidades de embarque, adiantamento) e a planilha de controle compartilhada com cada cliente |

Todo caminho de erro termina em **comentário no card**: o assistente vê o motivo e decide. A
validação final com o cliente continua humana, de propósito.

## 3. Fluxo

```mermaid
flowchart TD
    T[Gatilho de tempo] --> CFG[Config]
    CFG --> J[Puxar Cards do Jira<br/>1 card por execução]
    J --> D{Desvio:<br/>Criação vs Atualização}

    D -->|Criação de Pedido| F[Filtro de CARD]
    F --> BLQ{Bloqueio:<br/>Transportadora bloqueada?}
    BLQ -->|sim| AVB[Aviso no Jira] --> FIM1((fim))
    BLQ -->|não| PA[Puxar Anexos] --> SW{Switch<br/>mimeType}
    SW -->|pdf| AC[AGENTE Classificador]
    SW -->|pdf| M1[Merge por posição]
    AC --> M1
    SW -->|imagem| AT[AGENTE Extrator tarifa]
    M1 --> AN[AGENTE Extrator notas]
    AN --> M2[Merge1 append]
    AT --> M2
    M2 --> TR[Tratamento de dados do Gemini<br/>consolida N documentos]
    TR --> OK{Leitura aprovada?}
    OK -->|não| AV1[Aviso: Erro de Leitura] --> FIM2((fim))
    OK -->|sim| CF[Checar CFOP] --> UE[Checar Unid. Emb] --> RS[Regra Unidade SP]
    RS --> MT[Match Transportador - Cliente] --> CO[Consolidador Final TMS]
    CO --> CE{Cliente com vínculo?}
    CE -->|não| AV2[Aviso: Cliente não Encontrado] --> FIM3((fim))
    CE -->|sim| MP[Mapear Planilha do Cliente] --> PL[Puxa linhas da planilha] --> DUP[Checa duplicidade]
    DUP --> HD{Há duplicidade?}
    HD -->|sim| AV3[Aviso no Jira] --> FIM4((fim))
    HD -->|não| PP[Preparar Dados Pedágio] --> NP{Exceção de pedágio?}
    NP -->|não| RB[BOT Rotas Brasil<br/>robô de pedágio] --> CL[Criar Linha na Planilha]
    NP -->|sim| CL
    CL --> AD[Buscar Tabela de Adiantamentos] --> AG[Calcular % Adiantamento]
    AG --> BT[BOT TMS<br/>cria o pedido] --> PC{Pedido criado?}
    PC -->|não| JE[Jira: Comentar erro TMS]
    PC -->|sim| GN[Gravar Nº do Pedido na Planilha] --> JP[Jira: Comentar Protocolo]

    D -->|Atualização de Tarifa| F1[Filtro de CARD1] --> PA1[Puxar Anexos1] --> AZ[Analyze document]
    AZ --> TR1[Tratamento de dados do Gemini1] --> MP1[Mapear Planilha do Cliente1]
    MP1 --> GR[Get rows: pedido na planilha] --> DUP1[Checa duplicidade1] --> EX{Pedido existe?}
    EX -->|sim| HR[HTTP: atualizar tarifa no TMS] --> UR[Update row] --> CM[Comentário de sucesso]
    EX -->|não| CM1[Comentário: pedido não encontrado]
```

Descrição nó a nó, contratos e bases: [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).

## 4. Decisões de projeto

- **Regra de exclusão com consequência financeira não fica no prompt.** O bloqueio total de uma
  transportadora na Criação de Pedido (ela passou a criar os próprios pedidos; processar geraria
  duplicata) é um `IF` determinístico logo depois do `Filtro de CARD`, **antes** de baixar anexo e
  de gastar token. Um LLM pode "esquecer" uma instrução; um `IF` não. O ramo de Atualização de
  Tarifa não passa por ele.
- **IA para ler, código para decidir.** Os agentes só leem documento e devolvem JSON. Escolher a
  nota principal, aplicar a carta de correção, validar vínculo, checar duplicidade e montar o
  pedido é JavaScript auditável.
- **Três agentes com papéis separados.** Classificar antes de extrair deixa o prompt de extração
  mais curto e condicional ao tipo de documento; o comprovante de tarifa (imagem) tem agente próprio.
- **Prompts versionados como fonte da verdade.** O texto de cada prompt está em [`agentes/`](agentes/);
  o nó do n8n é espelho. Um teste garante que os dois são idênticos.
- **Caminho absoluto entre nós.** Nós de IA e HTTP do n8n perdem o `$json` de etapas anteriores;
  toda referência aponta para o nó de origem: `$('Filtro de CARD').item.json...`. Fora dos nós
  Code, a vitrine usa **`.item`** (o item pareado ao que está sendo processado), não `.first()`
  (sempre o item 1 — com dois cards na mesma execução, carimbaria o card B com os dados do A).
- **Um card por execução.** Os nós Code consolidam todos os anexos da execução num único pedido;
  por isso o Jira busca `limit = 1`. Escalar = sub-workflow por card, não aumentar o limite.
- **Bases no Google Sheets de propósito.** A coordenação edita vínculos, CFOPs e unidades sem
  depender de quem programa.
- **Configuração fora do código.** IDs de planilha, URL do robô, JQL e os IDs dos campos
  personalizados do Jira saem de um nó `Config` (ou n8n Variables); credenciais só no gerenciador
  de credenciais do n8n. Nenhum `customfield_<número>` fica fixo em nó Code ou expressão.
- **Falha visível.** Erro vira comentário no card ou erro HTTP explícito do robô — nunca um campo
  vazio que segue o fluxo.

## 5. Resultado

O que está medido e documentado:

| Item | Resultado |
|---|---|
| Nós na vitrine | 64 (órfãos e nós de teste do original removidos; `Config`, bloqueio, aviso e nota de configuração adicionados) |
| Referências `.first()` no original | dezenas, espalhadas por vários nós |
| `.first()` fora de nós Code na vitrine | 0 (exceto o nó `Config`, item único por definição) |
| Riscos e defeitos registrados na auditoria | registro completo nó a nó; versão de portfólio em [`docs/RISCOS.md`](docs/RISCOS.md) |
| Erro de leitura medido num card de teste (`flash-lite`) | parte relevante dos identificadores (CNPJ/IE) com dígito trocado; não se repetiu na execução seguinte (motivo do próximo passo: validar dígito verificador) |
| Testes automatizados offline da vitrine | 94 |

Ainda sem medição, e por isso não publicado: tempo médio por card (manual × automatizado), volume
mensal e taxa de cards concluídos sem intervenção. A medição planejada é contar os cards por mês,
cronometrar 10 pedidos feitos à mão e calcular pedidos criados ÷ cards recebidos.

Estado da operação original: execução **manual e supervisionada**, um card por vez.

## 6. Como importar o workflow no n8n

1. n8n → *Workflows* → *Import from File* → [`n8n/esteira-pedidos.json`](n8n/esteira-pedidos.json).
2. Crie as credenciais no gerenciador do n8n e associe aos nós (o export só traz placeholders
   `CREDENCIAL_*`):
   - **Google Gemini (PaLM) API** — nós `AGENTE *` e `Analyze document`. Use chave **corporativa**.
   - **Google Sheets OAuth2** — nós de planilha.
   - **Jira Software Cloud** — nós de card e comentário.
   - **Header Auth** — nome do header `X-Api-Token`, valor = o token do robô — nós
     `BOT Rotas Brasil (Python)`, `BOT TMS (Python)` e `HTTP Request`.
3. Preencha o nó **`Config`** (ou crie n8n Variables com os mesmos nomes — o nó usa
   `$vars.NOME || 'placeholder'`):

   | Variável | Conteúdo |
   |---|---|
   | `JIRA_JQL` | JQL da fila de cards (o nó Jira busca 1 por execução) |
   | `ROBO_BASE_URL` | URL HTTPS do túnel que aponta para o robô |
   | `PLANILHA_BASES_ID` | ID da planilha com `Base_CFOP`, `Base_Clientes_Transportador`, `Base_Embarque`, `Clientes_Adt` |
   | `MAPA_PLANILHAS_JSON` | `{"ALFA":"<id>","GAMA":"<id>",...}` — planilha de controle de cada transportadora |

4. Preencha, no mesmo `Config`, os **IDs dos campos personalizados do Jira** da sua instância
   (formato `customfield_<número>`; no Jira: *Configurações → Itens → Campos personalizados*, ou
   `GET /rest/api/3/field`). O export traz marcadores `customfield_PREENCHER_*`: enquanto um campo
   obrigatório não for preenchido, o `Filtro de CARD` para com erro explícito dizendo qual falta.

   | Campo lógico (variável) | O que é no card | Lido por |
   |---|---|---|
   | `JIRA_CAMPO_TIPO_SOLICITACAO` | tipo do card (lista; contém "Criação de Pedido" ou não) | `Desvio: Criação vs Atualização` |
   | `JIRA_CAMPO_NUM_PEDIDO` | número do pedido | `Filtro de CARD`/`CARD1`, `Tratamento de dados do Gemini1` |
   | `JIRA_CAMPO_CNPJ` | CNPJ informado no card | `Filtro de CARD`/`CARD1` |
   | `JIRA_CAMPO_COLETA` | local de coleta | `Filtro de CARD`/`CARD1` |
   | `JIRA_CAMPO_ENTREGA` | local de entrega | `Filtro de CARD`/`CARD1` |
   | `JIRA_CAMPO_PRODUTO` | mercadoria | `Filtro de CARD`/`CARD1` |
   | `JIRA_CAMPO_OBSERVACOES` | observações | `Filtro de CARD`/`CARD1` |
   | `JIRA_CAMPO_TARIFA` | tarifa informada | `Filtro de CARD`/`CARD1` |
   | `JIRA_CAMPO_TEM_NOTA_COLETA` | pergunta "Tem nota da fazenda/coleta?" (lista) | `Filtro de CARD`/`CARD1` |
   | `JIRA_CAMPO_TEM_CARTA_CORRECAO` | pergunta "Tem carta de correção?" (lista) | `Filtro de CARD`/`CARD1` |
   | `JIRA_CAMPO_TRANSPORTADOR` | transportador (lista) | `Filtro de CARD`/`CARD1` |
   | `JIRA_CAMPO_CNPJ_PAGADOR` | CNPJ do pagador — **opcional**; sem ele, a eleição da nota principal pula esse critério | `Tratamento de dados do Gemini`/`Gemini1` |
5. **TLS:** se o n8n estiver atrás de proxy com inspeção, **não** desligue a verificação de
   certificado. Exporte a CA corporativa em PEM e suba o n8n com
   `NODE_EXTRA_CA_CERTS=/caminho/ca-corporativa.pem`.

## 7. Como rodar o robô e os testes

Requisitos: Windows, Python 3.12, Google Chrome. O chromedriver é resolvido pelo próprio Selenium.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt          # atrás de proxy corporativo: pip install --use-feature=truststore -r ...

Copy-Item robo\.env.exemplo robo\.env
python -m robo.cofre gerar-token ROBO_API_TOKEN   # grava no Cofre do Windows e mostra o token uma vez (cole no n8n)

python -m robo                                 # sobe em http://127.0.0.1:5000
```

Exponha a porta só por um túnel HTTPS (ex.: `ngrok http 5000`), nunca abrindo a porta na rede.

Chamada de exemplo:

```powershell
$h = @{ "X-Api-Token" = "<token>" }
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:5000/calcular_pedagio -Headers $h `
  -ContentType "application/json" -Body '{"origem":"Rio Claro/SP","destino":"Paranaguá/PR"}'
# -> { "status": "sucesso", "ppt_pedagio": ..., "valor_pedagio": ... }
```

Testes (offline — não abrem navegador, não chamam rede):

```powershell
python -m pytest testes -q
```

Cobrem: limpeza do valor em reais, cálculo do PPT (divisor 50), validação do payload,
autenticação do endpoint (incluindo uso de `hmac.compare_digest`), limite de corpo, erros sem
stack trace, serialização das consultas, Cofre, e checagens estáticas do workflow (credenciais
placeholder, `.item`, posição do bloqueio, campos do Jira vindos do `Config`, prompts idênticos aos
de `agentes/`).

## 8. Estrutura

```
README.md · SEGURANCA.md · requirements*.txt
docs/      NEGOCIO.md (processo, glossário, AS IS/TO BE) · ARQUITETURA.md · RISCOS.md
agentes/   prompts dos agentes (fonte da verdade)
n8n/       esteira-pedidos.json (workflow limpo) · code/*.js (nós Code, um arquivo por nó)
robo/      app.py (Flask) · pedagio.py (regras puras) · rotasbrasil.py (Selenium) · seletores.py (site público) · cofre.py
testes/    pytest
```

## 9. Limitações

- **Só o robô de pedágio está aqui.** Os dois robôs que escrevem no TMS (criar pedido, atualizar
  tarifa) operam um sistema interno e ficaram fora da vitrine; os nós do n8n que os chamam estão
  no workflow como contrato (mesmo padrão de autenticação).
- **Leitura de documento por LLM erra dígito.** CNPJ/CPF lidos por modelo leve vieram com dígito
  trocado em teste. Próximos passos registrados: validar dígito verificador e ler o **XML** da
  NF-e quando houver, em vez do PDF.
- **Um card por execução** (ver decisões). Volume alto pede sub-workflow por card.
- **XPath de site de terceiro.** Mudança de layout do site de pedágio quebra a extração — agora
  com erro explícito (`502 extracao_falhou`), mas quebra.
- **Servidor de desenvolvimento do Flask** atrás do túnel; para uso contínuo, um servidor WSGI
  e o robô como serviço do Windows.
- Riscos residuais completos: [`SEGURANCA.md`](SEGURANCA.md) e [`docs/RISCOS.md`](docs/RISCOS.md).


---

## Autor

**Leonardo Machado Loureiro** · Engenharia de Produção (Escola Politécnica da USP) · automação de processos,
RPA, agentes de IA e dados · [LinkedIn](https://www.linkedin.com/in/leonardomloureiro/)
