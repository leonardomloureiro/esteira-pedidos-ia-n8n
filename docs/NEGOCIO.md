# Contexto de negócio — processo Pedidos

Leia isto **antes** do workflow. Explica *por que* a esteira é do jeito que é.
Nomes de empresas e pessoas são fictícios.

## 1. A empresa e a squad

A transportadora opera **sem frota própria**: contrata motoristas para cada frete. Dentro dela,
uma squad **empresta crédito a outras transportadoras** (capital de giro). O processo **Pedidos**
vive nessa squad.

Nesse modelo, documento fiscal não é burocracia: é a evidência de que o frete existe, e é sobre
ela que o crédito se sustenta. Por isso o processo é rígido com conferência, e por isso dado errado
na planilha custa caro — a planilha é **controle compartilhado com o cliente**.

## 2. Glossário

| Termo | O que é |
|---|---|
| **Pedido** | Unidade central. Criado no TMS a partir de um card do Jira. Um pedido gera vários CT-es. |
| **TMS** | Sistema de gestão de transporte onde o pedido é criado. |
| **Card (Jira)** | Onde tudo começa. Aberto pelo cliente, com campos (cliente, transportador, CNPJ, tarifa, coleta, entrega) e anexos. |
| **Planilha de controle** | Google Sheets compartilhado com cada transportadora, uma aba por cliente. É dela que sai a checagem de duplicidade. |
| **Tarifa** | Valor acordado do frete. Alterá-la exige comprovante do cliente (print de conversa ou foto) — obrigatório. |
| **PPT Pedágio** | Valor do pedágio da rota (caminhão de 9 eixos) consultado num site público e **dividido por 50**. O divisor é regra de negócio fechada. |
| **NF-e / DANFE** | Nota Fiscal Eletrônica (modelo 55) e seu espelho em PDF. Documento da **mercadoria**: emitente, destinatário, natureza da operação, CFOP, modalidade de frete. Entrada principal dos agentes. |
| **Nota complementar** | Outra NF-e anexada ao card, normalmente a da fazenda/armazém de origem: é ela que diz o local físico de coleta. |
| **Carta de correção (CC-e)** | Documento que corrige campos da nota. O que está na "descrição da correção" prevalece sobre a nota. |
| **CT-e / MDF-e** | Conhecimento de transporte (documento do **serviço**) e manifesto da viagem. |
| **CFOP** | Código fiscal da operação. Define o tipo de pedido no TMS e se é exportação (`P-E`) ou mercado interno (`P-D`). |
| **Remetente / Destinatário / Cliente** | Três papéis distintos. O **Cliente** (quem paga o frete) sai da Regra Soberana do Frete, não do que está escrito no Jira. |

## 3. Regras de negócio centrais

- **Regra Soberana do Frete** — campo *Frete por conta* da nota: `0` (Emitente) → Cliente =
  Remetente; `1` (Destinatário) → Cliente = Destinatário. Prevalece sobre o Jira. Os demais valores
  do campo (`2`, `3`, `4`, `9`) não têm regra definida — ponto em aberto.
- **Tolerância de nome** — o Jira usa nome curto (`BETA`), a nota traz a razão social
  (`BETA INDUSTRIA DE ALIMENTOS S.A`): é o mesmo cliente.
- **Gatilho supremo** — remetente completamente diferente do cliente do Jira (ex.: um produtor
  pessoa física, `JOAO DAS NEVES`) → o documento é **nota complementar**.
- **Cascata de coleta** — Retirada → Coleta → "adquirida de"; senão, nota complementar; senão,
  endereço do cliente. **Cascata de entrega** — Transbordo → Entrega → Descarga; senão, destinatário.
- **Anti-roubo** — nunca usar o CNPJ da entrega para preencher a coleta. Coleta em pessoa física
  → CPF no campo do documento da coleta.
- **Bloqueio total** — a **Transportadora Alfa** passou a criar os próprios pedidos: card de
  Criação de Pedido dela é barrado antes de qualquer processamento (Atualização de Tarifa segue).
- **Bloqueios por cliente** — Alfa × Clientes Epsilon, Zeta, Eta; Gama × Clientes Teta, Iota →
  revisão manual.
- **Exceção de pedágio** — o código pula a consulta para Transportadora Gama com Nu Agroindustrial
  ou Xi Cooperativa. A auditoria não confirmou isso como regra vigente; está mantido como no
  original e registrado como ponto em aberto.
- **Unidade de embarque** — a da UF de origem da carga; sem cadastro para a UF, a de SP.
- **Adiantamento** — percentual máximo por transportadora, numa base editável.

## 4. Processo 1 — Criação de Pedido

### 4.1 Como era (AS IS)

```mermaid
flowchart TD
    A[Cliente abre card no Jira] --> B[Assistente lê notas e card]
    B --> C{Pedido igual já existe<br/>na planilha?}
    C -->|sim| W1[Avisa o cliente por WhatsApp<br/>e espera correção] --> B
    C -->|não| D[Analisa a nota e confere a tarifa]
    D --> E{Nota ok?}
    E -->|não| W2[Cliente reenvia/corrige] --> B
    E -->|sim| F[Preenche a planilha]
    E -->|sim| G[Calcula PPT Pedágio no site]
    F --> H[Cria o pedido no TMS]
    G --> H
    H --> I[Anota o nº do pedido na planilha] --> J[Atualiza o card]
    J --> K{Cliente valida<br/>por WhatsApp?}
    K -->|sim| L[Finaliza o card]
    K -->|não| B
```

### 4.2 Como deve ficar (TO BE)

Quase tudo desce para o robô; o assistente aparece só no tratamento de erro e na validação final.

```mermaid
flowchart TD
    A[Cliente abre card no Jira] --> B[BOT lê notas e card]
    B --> C{Leitura ok?}
    C -->|não| X[BOT comenta o erro no card<br/>assistente analisa e finaliza]
    C -->|sim| D[BOT prepara os dados<br/>consultando as bases]
    D --> E{Cliente encontrado?}
    E -->|não| X
    E -->|sim| F{Pedido igual<br/>na planilha?}
    F -->|sim| X
    F -->|não| G[BOT consulta o pedágio] --> H[BOT cria linha na planilha]
    H --> I[BOT cria o pedido no TMS] --> J[BOT anota o nº na planilha]
    J --> K{Deu certo?}
    K -->|não| X
    K -->|sim| L[Assistente valida com o cliente]
```

Todo caminho de erro termina em **aviso no card**: o desenho do processo já prevê falha visível.
Esse é o critério de qualidade da implementação.

## 5. Processo 2 — Atualização de Tarifa

O pedido **já existe**; o trabalho é conferir e trocar um valor.

```mermaid
flowchart TD
    A[Cliente abre card] --> B[BOT lê nota e comprovante de tarifa]
    B --> C{Pedido existe na planilha?}
    C -->|sim| D[BOT atualiza a tarifa no TMS] --> E[BOT atualiza a planilha] --> F[Comenta sucesso no card]
    C -->|não| G[BOT comenta no card<br/>assistente analisa]
```

### A duplicidade tem significado invertido entre os dois processos

| | Encontrou pedido igual | Não encontrou |
|---|---|---|
| **Criação de Pedido** | erro — já existe, avisa e para | segue e cria |
| **Atualização de Tarifa** | caminho correto — o pedido tem de existir | erro — não há o que atualizar |

O mesmo passo, com os mesmos campos de comparação, leva a conclusões opostas. Se um dia os dois
fluxos compartilharem a função de comparação, inverter o ramo por engano não gera erro nenhum: cria
pedido duplicado ou altera a tarifa de outro pedido. Por isso as duas implementações são separadas.

## 6. Onde o WhatsApp entra

A conversa com o cliente acontece fora do Jira. O comprovante de tarifa nasce lá e é anexado à mão.
No AS IS, os avisos de erro também iam por WhatsApp, sem registro; no TO BE o robô avisa **no card**
— ganho de rastreabilidade, não só de velocidade.
