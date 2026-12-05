"""Endpoint Flask: autenticação, limites, validação, erros sem stack trace, serialização.

Nenhum teste abre navegador: a consulta ao site é substituída por uma função falsa.
"""
import threading
import time

import pytest

import robo.app as modulo_app
from robo.app import HEADER_TOKEN, criar_app, token_valido
from robo.rotasbrasil import ExtracaoFalhou, SiteIndisponivel

TOKEN = "t" * 40
CORPO_OK = {"origem": "Rio Claro/SP", "destino": "Paranaguá/PR"}


def _cliente(consultar=None, **kw):
    consultar = consultar or (lambda o, d: "R$ 1.234,56")
    return criar_app(TOKEN, consultar=consultar, **kw).test_client()


def _post(cliente, corpo=CORPO_OK, token=TOKEN, **kw):
    headers = {HEADER_TOKEN: token} if token is not None else {}
    return cliente.post("/calcular_pedagio", json=corpo, headers=headers, **kw)


# ---------- autenticação
def test_sucesso_com_token_correto():
    r = _post(_cliente())
    assert r.status_code == 200
    assert r.get_json() == {"status": "sucesso", "ppt_pedagio": 24.69, "valor_pedagio": 1234.56}


@pytest.mark.parametrize("token", [None, "", "errado", TOKEN[:-1], TOKEN + "x", "x" * 300])
def test_recusa_sem_token_ou_token_errado(token):
    chamado = []
    r = _post(_cliente(consultar=lambda o, d: chamado.append(1) or "R$ 1,00"), token=token)
    assert r.status_code == 401
    assert r.get_json()["codigo"] == "nao_autorizado"
    assert chamado == []  # o navegador nem chega a abrir


def test_comparacao_usa_hmac_compare_digest(monkeypatch):
    chamadas = []
    original = modulo_app.hmac.compare_digest

    def espiao(a, b):
        chamadas.append((type(a), type(b)))
        return original(a, b)

    monkeypatch.setattr(modulo_app.hmac, "compare_digest", espiao)
    assert token_valido(TOKEN, TOKEN) is True
    assert token_valido("outro" * 8, TOKEN) is False
    assert chamadas == [(bytes, bytes), (bytes, bytes)]


def test_auth_antes_de_ler_o_corpo():
    r = _cliente().post("/calcular_pedagio", data="isto nao e json", content_type="application/json")
    assert r.status_code == 401


@pytest.mark.parametrize("token", ["", None, "curto"])
def test_app_nao_sobe_sem_token_forte(token):
    with pytest.raises(ValueError):
        criar_app(token, consultar=lambda o, d: "R$ 1,00")


# ---------- corpo / validação
def test_corpo_grande_demais_413():
    r = _post(_cliente(), corpo={"origem": "A" * 5000 + "/SP", "destino": "Paranaguá/PR"})
    assert r.status_code == 413
    assert r.get_json()["codigo"] == "corpo_grande_demais"


def test_exige_json():
    r = _cliente().post("/calcular_pedagio", data="origem=x", headers={HEADER_TOKEN: TOKEN},
                        content_type="application/x-www-form-urlencoded")
    assert r.status_code == 415


def test_json_malformado():
    r = _cliente().post("/calcular_pedagio", data="{origem:", headers={HEADER_TOKEN: TOKEN},
                        content_type="application/json")
    assert r.status_code == 400
    assert r.get_json()["codigo"] == "json_invalido"


@pytest.mark.parametrize("corpo", [
    {"origem": "Rio Claro/SP"},
    {"origem": "Rio Claro/SP", "destino": "Paranaguá/ZZ"},
    {"origem": "Rio Claro/SP", "destino": "Paranaguá/PR", "cmd": "rm"},
    ["Rio Claro/SP", "Paranaguá/PR"],
])
def test_payload_invalido_400(corpo):
    r = _post(_cliente(), corpo=corpo)
    assert r.status_code == 400
    assert r.get_json()["codigo"] == "payload_invalido"


def test_metodo_e_rota_errados_respondem_json():
    c = _cliente()
    assert c.get("/calcular_pedagio").status_code == 405
    r = c.post("/criar_pedido_tms", json={}, headers={HEADER_TOKEN: TOKEN})
    assert r.status_code == 404 and r.get_json()["status"] == "erro"


# ---------- falhas visíveis e sem stack trace
def test_falha_do_xpath_vira_erro_explicito():
    def quebra(o, d):
        raise ExtracaoFalhou("O valor do pedágio não apareceu no XPath esperado.")
    r = _post(_cliente(consultar=quebra))
    assert r.status_code == 502
    assert r.get_json()["codigo"] == "extracao_falhou"
    assert "XPath" in r.get_json()["mensagem"]


def test_timeout_do_site_504():
    def lento(o, d):
        raise SiteIndisponivel("O site demorou demais para responder.")
    assert _post(_cliente(consultar=lento)).status_code == 504


def test_texto_que_nao_e_valor_vira_502():
    r = _post(_cliente(consultar=lambda o, d: "Pedágio = consulte"))
    assert r.status_code == 502
    assert r.get_json()["codigo"] == "valor_invalido"


def test_erro_inesperado_sem_stack_trace():
    def explode(o, d):
        raise KeyError("segredo-interno /c/caminho/arquivo.py linha 42")
    r = _post(_cliente(consultar=explode))
    corpo = r.get_data(as_text=True)
    assert r.status_code == 500
    assert r.get_json()["codigo"] == "erro_interno"
    assert "ref" in r.get_json()
    assert "Traceback" not in corpo and "segredo-interno" not in corpo and "arquivo.py" not in corpo


# ---------- concorrência: uma consulta por vez
def test_consultas_simultaneas_sao_serializadas():
    ativos, pico = [0], [0]
    trava = threading.Lock()

    def consulta_lenta(o, d):
        with trava:
            ativos[0] += 1
            pico[0] = max(pico[0], ativos[0])
        time.sleep(0.15)
        with trava:
            ativos[0] -= 1
        return "R$ 100,00"

    app = criar_app(TOKEN, consultar=consulta_lenta)
    resultados = []

    def chamar():
        with app.test_client() as c:
            resultados.append(_post(c).status_code)

    threads = [threading.Thread(target=chamar) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert resultados == [200] * 4
    assert pico[0] == 1


def test_fila_cheia_devolve_503():
    liberar = threading.Event()

    def presa(o, d):
        liberar.wait(2)
        return "R$ 1,00"

    app = criar_app(TOKEN, consultar=presa, espera_fila=0.05)
    primeira = threading.Thread(target=lambda: _post(app.test_client()))
    primeira.start()
    time.sleep(0.1)
    r = _post(app.test_client())
    liberar.set()
    primeira.join()
    assert r.status_code == 503
    assert r.get_json()["codigo"] == "ocupado"
