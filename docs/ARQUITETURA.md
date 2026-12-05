# Arquitetura

## 1. Componentes

```
Jira Cloud ──(API)──► n8n self-hosted ──(HTTPS + X-Api-Token)──► túnel ──► 127.0.0.1:5000
                         │   │                                            robô Flask + Selenium
                         │   └──► Gemini (3 agentes + 1 no ramo de tarifa)   (máquina local)
                         └──────► Google Sheets (bases + planilhas de controle)
```

| Componente | Detalhe |
|---|---|
| Orquestrador | n8n self-hosted num servidor Linux remoto |
| Túnel | HTTPS (ex.: ngrok) — existe para o **n8n alcançar o robô** na máquina local, não para o Jira alcançar o n8n |
| Robô | Flask em `127.0.0.1`, uma consulta por vez, autenticado por header |
| IA | Gemini (`gemini-3.1-flash-lite` nos 4 nós) com *retry* ligado |
| Dados | Google Sheets (bases editáveis + planilha de controle por transportadora) |

## 2. Workflow — ramo A (Criação de Pedido)

| # | Nó | Tipo | Papel |
|---|---|---|---|
| 1 | `Gatilho de tempo` | Schedule | desligado no export (`active: false`); execução manual |
| 2 | `Config` | Set | IDs de planilha, URL do robô, JQL e IDs dos campos do Jira (`JIRA_CAMPO_*`) — de n8n Variables ou placeholder |
| 3 | `Puxar Cards do Jira` | Jira | JQL do `Config`, **limit 1** |
| 4 | `Desvio: Criação vs Atualização` | IF | campo de tipo do card (`JIRA_CAMPO_TIPO_SOLICITACAO`) contém "Criação de Pedido" |
| 5 | `Filtro de CARD` | Code | extrai campos do card; normaliza o nome do transportador (`clienteLimpo`) |
| 6 | `Bloqueio: Transportadora bloqueada?` | IF | **bloqueio total** determinístico → aviso no card e fim |
| 7 | `Puxar Anexos` | Jira | baixa os anexos (binário) |
| 8 | `Switch` | Switch | `mimeType` contém `pdf` → saída 0; `image` → saída 1 |
| 9 | `AGENTE Classificador` | Gemini | `TIPO_DOCUMENTO` de cada PDF |
| 10 | `Merge` | Merge (combine by position) | junta o PDF com sua classificação |
| 11 | `AGENTE Extrator notas` | Gemini | extrai os campos conforme o tipo |
| 12 | `AGENTE Extrator tarifa` | Gemini | lê o comprovante (imagem) |
| 13 | `Merge1` | Merge (append) | empilha os JSONs |
| 14 | `Tratamento de dados do Gemini` | Code | **consolida N documentos num pedido** (abaixo) |
| 15 | `Gemini leu com sucesso?` | IF | `STATUS_AUDITORIA == APROVADO`; senão `Aviso: Erro de Leitura` |
| 16 | `Checar CFOP` | Sheets | `Base_CFOP` → `TIPO_PEDIDO_TMS` |
| 17 | `Checar Unid. Emb` | Sheets | `Base_Embarque` filtrada pelo transportador |
| 18 | `Regra Unidade SP` | Code | unidade da UF de origem; senão SP; senão erro explícito |
| 19 | `Match Transportador - Cliente` | Sheets | `Base_Clientes_Transportador` filtrada pelo transportador |
| 20 | `Consolidador Final TMS` | Code | valida vínculo cliente↔transportador e troca o nome lido pelo nome oficial |
| 21 | `Cliente Encontrado?` | IF | sem vínculo → `Aviso: Cliente não Encontrado` |
| 22 | `Mapear Planilha do Cliente` | Code | planilha da transportadora (mapa no `Config`) e aba do cliente |
| 23 | `Puxa linhas da planilha` | Sheets | linhas existentes da aba |
| 24 | `Checa duplicidade` | Code | compara CNPJ/IE de cliente, remetente, destinatário, coleta, entrega + mercadoria |
| 25 | `Há duplicidade?` | IF | duplicado → aviso no card (nó `Aviso: Rota Inválida`, nome herdado) |
| 26 | `Preparar Dados Pedágio` | Code | marca `pular_rpa_pedagio` (exceção) |
| 27 | `Precisa de Pedágio?` | IF | **verdadeiro = pular** o robô (o nome engana; a lógica está certa) |
| 28 | `BOT Rotas Brasil (Python)` | HTTP | `POST /calcular_pedagio` |
| 29 | `Criar Linha na Planilha` | Sheets | append na aba do cliente |
| 30 | `Buscar Tabela de Adiantamentos` → `Aguardar Dados` → `Calcular % Adiantamento` | Sheets/Merge/Code | percentual por transportadora |
| 31 | `BOT TMS (Python)` | HTTP | `POST /criar_pedido_tms` (robô fora desta vitrine) |
| 32 | `Pedido TMS Criado?` | IF | erro → `Jira: Comentar erro TMS`; sucesso → `Gravar Num do Pedido na Planilha` → `Jira: Comentar Protocolo` |

## 3. Workflow — ramo B (Atualização de Tarifa)

`Filtro de CARD1` → `Puxar Anexos1` → `Analyze document` (Gemini, prompt único que classifica e
extrai) → `Tratamento de dados do Gemini1` → `Mapear Planilha do Cliente1` → `Get row(s) in sheet`
(procura o nº do pedido) → `Checa duplicidade1` → `If` (linha encontrada?) → `HTTP Request`
(`POST /atualizar_tarifa_tms`) → `Update row in sheet` → comentário de sucesso; senão comentário
"pedido não encontrado".

## 4. O coração: consolidar N documentos num pedido

`Tratamento de dados do Gemini` recebe um JSON por anexo e monta **um** pedido:

1. **Elege a nota principal** entre as `APROVADO`, em cascata: CNPJ do pagador (se o card trouxer),
   depois nome do cliente, depois filtro "não é fazenda/sítio/armazém", depois a primeira válida.
2. **Preenche o pedido** com a principal (tarifa da nota é ignorada — tarifa vem do comprovante).
3. **Aplica a carta de correção** campo a campo, registrando cada troca em `COMPLEMENTO`.
4. **Usa as complementares** para coleta/entrega, respeitando a hierarquia de autoridade
   (complementar fala mais alto que a principal sobre o local físico de coleta).
5. **Blindagem do cliente** pela modalidade de frete.
6. **Auditoria final**: tarifa, nome/CNPJ/IE da coleta ausentes → `FALTA_DADOS` com o motivo.

Por consolidar **todos** os itens da execução, o fluxo processa **um card por execução**.

## 5. `.first()` × `.item`

- `$('Nó').first()` devolve sempre o **item 1** do nó citado.
- `$('Nó').item` devolve o item **pareado** ao que está sendo processado agora (o n8n rastreia de
  qual item de entrada cada saída veio).

Com um card e um anexo, os dois dão o mesmo resultado — e por isso o defeito não aparece em teste.
Com dois cards na mesma execução, `.first()` faz o anexo do card B ser avaliado contra os dados do
card A e gravado com a chave do card A, sem erro.

Na vitrine:

- **Nós de expressão** (prompts, corpo HTTP, filtros do Sheets, comentários do Jira): `.item`.
- **Nó `Config`**: `.first()` — tem um item só por definição.
- **Nós Code em modo "todos os itens"**: `.item` não existe nesse modo; usam `.first()`, o que é
  correto **porque** o Jira traz 1 card por execução. Para processar uma fila na mesma execução, o
  caminho é um sub-workflow por card (Execute Workflow), não trocar o limite.

## 6. Bases no Google Sheets

Planilha de bases (`Config.PLANILHA_BASES_ID`), editada pela coordenação sem depender de código:

| Aba | Colunas usadas | Usada por |
|---|---|---|
| `Base_CFOP` | `CFOP` (com ponto, ex. `5.501`), `TIPO_PEDIDO_TMS` | `Checar CFOP` |
| `Base_Clientes_Transportador` | `TRANSPORTADOR`, `CLIENTE` (nome oficial no TMS) | `Match Transportador - Cliente` |
| `Base_Embarque` | `TRANSPORTADOR`, `UF_DESTINO`, `UNID_EMBARQUE` | `Checar Unid. Emb` + `Regra Unidade SP` |
| `Clientes_Adt` | `CLIENTE` (transportadora), `Adiantamento` | `Calcular % Adiantamento` |

Planilha de controle (uma por transportadora, `Config.MAPA_PLANILHAS_JSON`): uma aba por cliente
(nome da aba = nome do cliente em maiúsculas), cabeçalho na linha 2, dados a partir da linha 3.
Colunas: `CLIENTE`, `MUNICIPIO CLIENTE`, `CNPJ CLIENTE`, `IE CLIENTE`, `REMETENTE`, `MUNICIPIO REM`,
`CNPJ REM`, `IE REM`, `DESTINATÁRIO`, `MUNICIPIO DEST`, `CNPJ DEST`, `IE DEST`, `COLETA`,
`COMPLEMENTO`, `CNPJ COLETA`, `IE COLETA`, `ENTREGA`, `CNPJ ENTREGA`, `IE ENTREGA`, `MERCADORIA`,
`TARIFA`, `ORIGEM`, `DESTINO`, `PPT PEDÁGIO`, `NÚM PEDIDO`, além de `TIPO`, `STATUS`, `OBSERVAÇÕES`.

**Cuidado conhecido:** a ordem das linhas importa quando há chave repetida (a primeira ganha), e o
Sheets come zero à esquerda de CNPJ/IE se a coluna não for texto — o que faz a duplicidade nunca
casar. Ver `docs/RISCOS.md`.

## 7. Contratos HTTP dos robôs

Todas as rotas exigem `X-Api-Token` e `Content-Type: application/json`.

**`POST /calcular_pedagio`** (implementado em `robo/`)

```json
{ "origem": "Rio Claro/SP", "destino": "Paranaguá/PR" }
```

| HTTP | `codigo` | Quando |
|---|---|---|
| 200 | — | `{"status":"sucesso","ppt_pedagio":24.69,"valor_pedagio":1234.56}` |
| 400 | `payload_invalido` / `json_invalido` | formato `Cidade/UF`, UF, campos |
| 401 | `nao_autorizado` | token ausente/errado |
| 413 | `corpo_grande_demais` | > 2 KB |
| 415 | `tipo_nao_suportado` | não é JSON |
| 502 | `extracao_falhou` / `valor_invalido` | XPath não achou o valor / texto não é valor em reais |
| 503 | `ocupado` | outra consulta em andamento por mais de 90 s |
| 504 | `site_indisponivel` | timeout do site |
| 500 | `erro_interno` | inesperado; detalhe só no log, pelo `ref` |

**`POST /criar_pedido_tms`** (fora da vitrine) — corpo montado pelo nó `BOT TMS (Python)`: cliente,
remetente, destinatário, coleta e entrega (nome, CNPJ, IE), mercadoria, cidades de origem e destino,
unidade de embarque, `ppt_pedagio`, `ppt_tarifa`, `adiantamento_max` e `pd_cli_transf`
(regra: CFOP `5501/6501/5502/6502/7501/6505` ou iniciado em `7` → `P-E`; senão `P-D`). Resposta:
`status`, `numero_interno`, `alertas`.

**`POST /atualizar_tarifa_tms`** (fora da vitrine) — `{ "numero_pedido": "...", "nova_tarifa": "..." }`.

## 8. Configuração TLS do n8n atrás de proxy corporativo

Não desligue a verificação (`NODE_TLS_REJECT_UNAUTHORIZED=0`, *Ignore SSL Issues*). Faça o n8n
confiar também na CA do proxy:

```bash
# CA corporativa exportada em PEM (Base-64) pela TI
export NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-corporativa.pem
n8n start
```

O Node.js passa a aceitar certificados assinados por essa CA **além** das CAs públicas; tudo o mais
continua verificado.
