"""Checagens estáticas do workflow do n8n (sem n8n rodando).

Garantem que o export continua importável e que as correções da vitrine não regrediram.
"""
import json
import re
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
WF = json.loads((RAIZ / "n8n" / "esteira-pedidos.json").read_text(encoding="utf-8"))
NOS = {n["name"]: n for n in WF["nodes"]}
TEXTO = json.dumps(WF, ensure_ascii=False)


def _saidas(nome):
    return [[c["node"] for c in (lst or [])] for lst in WF["connections"].get(nome, {}).get("main", [])]


def test_estrutura_importavel():
    assert {"name", "nodes", "connections", "settings"} <= set(WF)
    assert len(NOS) == len(WF["nodes"]), "nomes de nó duplicados"
    for n in WF["nodes"]:
        assert {"id", "name", "type", "typeVersion", "position", "parameters"} <= set(n)


def test_sem_metadados_de_instancia_nem_dados_fixados():
    for chave in ("pinData", "staticData", "meta", "id", "versionId"):
        assert chave not in WF


def test_conexoes_e_referencias_apontam_para_nos_existentes():
    for origem, tipos in WF["connections"].items():
        assert origem in NOS
        for saidas in tipos.values():
            for lst in saidas:
                for c in lst or []:
                    assert c["node"] in NOS
    for ref in set(re.findall(r"\$\('([^']+)'\)", TEXTO)):
        assert ref in NOS, f"referência a nó inexistente: {ref}"


def test_credenciais_sao_placeholders():
    for n in WF["nodes"]:
        for cred in n.get("credentials", {}).values():
            assert cred["id"].startswith("CREDENCIAL_")


def test_sem_url_real_nem_id_de_planilha():
    urls = re.findall(r"https?://[^\s\"'\\]+", TEXTO)
    assert all(u.endswith(".invalid") for u in urls), urls
    assert "docs.google.com" not in TEXTO
    assert "cachedResultUrl" not in TEXTO


def test_first_so_em_no_code_ou_no_config():
    """Fora dos nós Code, referência a outro nó usa .item (pareamento), exceto o Config (item único)."""
    for n in WF["nodes"]:
        if n["type"] == "n8n-nodes-base.code":
            continue
        p = json.dumps(n["parameters"], ensure_ascii=False)
        for alvo in re.findall(r"\$\('([^']+)'\)\.(?:first\(\)|all\(\)\[0\])", p):
            assert alvo == "Config", f"{n['name']} usa .first()/.all()[0] em {alvo}"


def test_bloqueio_total_antes_dos_agentes():
    """Regra de exclusão com consequência financeira: IF determinístico antes de baixar anexo."""
    bloq = NOS["Bloqueio: Transportadora bloqueada?"]
    assert bloq["type"] == "n8n-nodes-base.if"
    assert _saidas("Filtro de CARD") == [["Bloqueio: Transportadora bloqueada?"]]
    verdadeiro, falso = _saidas("Bloqueio: Transportadora bloqueada?")
    assert verdadeiro == ["Aviso: Transportadora bloqueada"]
    assert falso == ["Puxar Anexos"]
    assert "'ALFA'" in json.dumps(bloq["parameters"])


def test_bloqueio_nao_afeta_atualizacao_de_tarifa():
    criacao, atualizacao = _saidas("Desvio: Criação vs Atualização")
    assert criacao == ["Filtro de CARD"] and atualizacao == ["Filtro de CARD1"]
    assert _saidas("Filtro de CARD1") == [["Puxar Anexos1"]]


@pytest.mark.parametrize("no, rota", [
    ("BOT Rotas Brasil (Python)", "/calcular_pedagio"),
    ("BOT TMS (Python)", "/criar_pedido_tms"),
    ("HTTP Request", "/atualizar_tarifa_tms"),
])
def test_chamadas_ao_robo_autenticadas(no, rota):
    p = NOS[no]["parameters"]
    assert p["url"] == "={{ $('Config').first().json.ROBO_BASE_URL }}" + rota
    assert p["authentication"] == "genericCredentialType"
    assert p["genericAuthType"] == "httpHeaderAuth"
    assert "httpHeaderAuth" in NOS[no]["credentials"]


def test_campos_do_jira_vem_do_config():
    """Nenhum customfield_<número> fixo: os IDs de campo do Jira são configuráveis no nó Config."""
    assert not re.search(r"customfield_\d", TEXTO)
    config = {a["name"]: a["value"] for a in NOS["Config"]["parameters"]["assignments"]["assignments"]}
    campos = {k: v for k, v in config.items() if k.startswith("JIRA_CAMPO_")}
    assert len(campos) >= 12
    for nome, valor in campos.items():
        assert valor == "={{ $vars.%s || 'customfield_PREENCHER_%s' }}" % (nome, nome[len("JIRA_CAMPO_"):])
    fora_do_config = TEXTO.replace(json.dumps(NOS["Config"], ensure_ascii=False), "")
    usados = set(re.findall(r"JIRA_CAMPO_[A-Z_]+", fora_do_config)) - {"JIRA_CAMPO_"}  # "JIRA_CAMPO_*" em comentário
    assert usados and usados <= set(campos), usados - set(campos)
    desvio = NOS["Desvio: Criação vs Atualização"]["parameters"]["conditions"]["conditions"][0]
    assert "$('Config').first().json.JIRA_CAMPO_TIPO_SOLICITACAO" in desvio["leftValue"]


def test_um_card_por_execucao():
    p = NOS["Puxar Cards do Jira"]["parameters"]
    assert p["limit"] == 1 and not p.get("returnAll")


def test_consolidador_nao_descarta_rejeicao_de_vinculo():
    codigo = NOS["Consolidador Final TMS"]["parameters"]["jsCode"]
    corpo = codigo[codigo.index("json: {"):]
    assert corpo.index("...dadosGemini") < corpo.index("STATUS_AUDITORIA: statusFinal")


def test_prompts_dos_agentes_sao_expressao():
    for no in ("AGENTE Classificador", "AGENTE Extrator notas", "AGENTE Extrator tarifa", "Analyze document"):
        assert NOS[no]["parameters"]["text"].startswith("=")


def test_orfaos_de_teste_removidos():
    for nome in NOS:
        assert "TESTE" not in nome
    assert "Replace Me1" not in NOS


def test_prompts_versionados_iguais_ao_workflow():
    """agentes/*.md é a fonte da verdade: o texto tem de ser idêntico ao do nó."""
    pares = {
        "01-agente-classificador.md": "AGENTE Classificador",
        "02-agente-extrator-notas.md": "AGENTE Extrator notas",
        "03-agente-extrator-tarifa.md": "AGENTE Extrator tarifa",
        "04-analisador-ramo-tarifa.md": "Analyze document",
    }
    for arq, no in pares.items():
        md = (RAIZ / "agentes" / arq).read_text(encoding="utf-8")
        bloco = md.split("~~~~text\n", 1)[1].rsplit("\n~~~~", 1)[0]
        assert bloco == NOS[no]["parameters"]["text"], arq


def test_codigo_dos_nos_code_igual_ao_workflow():
    pasta = RAIZ / "n8n" / "code"
    for n in WF["nodes"]:
        if n["type"] != "n8n-nodes-base.code":
            continue
        arquivos = [p for p in pasta.glob("*.js") if f'"{n["name"]}"' in p.read_text(encoding="utf-8").splitlines()[0]]
        assert len(arquivos) == 1, n["name"]
        corpo = arquivos[0].read_text(encoding="utf-8").split("\n\n", 1)[1]
        assert corpo.rstrip() == n["parameters"]["jsCode"].rstrip()
