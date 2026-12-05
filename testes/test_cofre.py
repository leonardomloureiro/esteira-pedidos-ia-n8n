"""cofre.carregar(): preenche só o que o .env deixou vazio, sem tocar no Cofre real."""
import sys
import types

import pytest

from robo import cofre


@pytest.fixture
def keyring_falso(monkeypatch):
    guardado = {}
    mod = types.SimpleNamespace(
        get_password=lambda servico, chave: guardado.get((servico, chave)),
        set_password=lambda servico, chave, valor: guardado.__setitem__((servico, chave), valor),
    )
    monkeypatch.setitem(sys.modules, "keyring", mod)
    return guardado


def test_preenche_chave_vazia(monkeypatch, keyring_falso):
    keyring_falso[(cofre.SERVICO, "ROBO_API_TOKEN")] = "do-cofre"
    monkeypatch.setenv("ROBO_API_TOKEN", "")
    assert cofre.carregar() == ["ROBO_API_TOKEN"]
    import os
    assert os.environ["ROBO_API_TOKEN"] == "do-cofre"


def test_env_preenchido_tem_prioridade(monkeypatch, keyring_falso):
    keyring_falso[(cofre.SERVICO, "ROBO_API_TOKEN")] = "do-cofre"
    monkeypatch.setenv("ROBO_API_TOKEN", "do-env")
    assert cofre.carregar() == []
    import os
    assert os.environ["ROBO_API_TOKEN"] == "do-env"


def test_cofre_vazio_nao_inventa_valor(monkeypatch, keyring_falso):
    monkeypatch.delenv("ROBO_API_TOKEN", raising=False)
    assert cofre.carregar() == []
    import os
    assert "ROBO_API_TOKEN" not in os.environ


def test_cofre_com_erro_nao_derruba(monkeypatch):
    def falha(*a):
        raise RuntimeError("backend indisponível")
    monkeypatch.setitem(sys.modules, "keyring", types.SimpleNamespace(get_password=falha))
    monkeypatch.delenv("ROBO_API_TOKEN", raising=False)
    assert cofre.carregar() == []
