"""Regras puras do pedágio: limpeza do valor em reais, PPT, validação do payload."""
import pytest

from robo.pedagio import (DIVISOR_PPT, PayloadInvalido, ValorInvalido, calcular_ppt_pedagio,
                          limpar_valor_reais, montar_busca, validar_payload)


# ---------- limpeza do valor em reais
@pytest.mark.parametrize("texto, esperado", [
    ("R$ 1.234,56", 1234.56),
    ("R$1.234,56", 1234.56),
    ("R$ 987,10", 987.10),
    ("  R$ 12.345,00 ", 12345.00),
    ("1234,5", 1234.5),
    ("0,00", 0.0),
    ("850", 850.0),
    ("1.234", 1234.0),
])
def test_limpa_valor_em_reais(texto, esperado):
    assert limpar_valor_reais(texto) == pytest.approx(esperado)


@pytest.mark.parametrize("texto", [
    "", "R$", "Pedágio = ", "12.5", "1,234.56", "R$ 1.23,45", "abc", "R$ -10,00", "10,123",
])
def test_rejeita_texto_que_nao_e_valor(texto):
    with pytest.raises(ValorInvalido):
        limpar_valor_reais(texto)


def test_rejeita_valor_fora_da_faixa_plausivel():
    with pytest.raises(ValorInvalido):
        limpar_valor_reais("R$ 999.999,99")


def test_rejeita_nao_texto():
    with pytest.raises(ValorInvalido):
        limpar_valor_reais(None)  # type: ignore[arg-type]


# ---------- PPT Pedágio (regra de negócio: divisor 50)
def test_divisor_e_regra_de_negocio_fechada():
    assert DIVISOR_PPT == 50


@pytest.mark.parametrize("valor, ppt", [
    (1234.56, 24.69),
    (500.00, 10.00),
    (0.0, 0.0),
    (1.0, 0.02),
    (2500.0, 50.0),
])
def test_ppt_pedagio(valor, ppt):
    assert calcular_ppt_pedagio(valor) == ppt


def test_ppt_mesma_formula_do_original():
    # original: round(valor_float / 50, 2)
    for valor in (77.7, 1234.56, 3333.33, 49.99):
        assert calcular_ppt_pedagio(valor) == round(valor / 50, 2)


def test_ppt_recusa_negativo():
    with pytest.raises(ValorInvalido):
        calcular_ppt_pedagio(-1.0)


# ---------- montagem da busca
def test_monta_busca_com_nome_do_estado():
    assert montar_busca("Rio Claro/SP") == "Rio Claro, São Paulo"
    assert montar_busca("  São Paulo / sp ") == "São Paulo, São Paulo"
    assert montar_busca("Santana do Livramento/RS") == "Santana do Livramento, Rio Grande do Sul"
    assert montar_busca("Pau-d'Arco/PA") == "Pau-d'Arco, Pará"


@pytest.mark.parametrize("entrada", [
    "Rio Claro", "Rio Claro/XX", "/SP", "Rio/Claro/SP", "", "   ",
    "Cidade<script>/SP", "Rua 1/SP", "A" * 81 + "/SP", 123,
])
def test_busca_invalida(entrada):
    with pytest.raises(PayloadInvalido):
        montar_busca(entrada)


# ---------- payload completo
def test_payload_valido():
    assert validar_payload({"origem": "Rio Claro/SP", "destino": "Paranaguá/PR"}) == (
        "Rio Claro, São Paulo", "Paranaguá, Paraná")


@pytest.mark.parametrize("dados", [
    None, [], "texto",
    {},
    {"origem": "Rio Claro/SP"},
    {"origem": "Rio Claro/SP", "destino": "Paranaguá/PR", "extra": 1},
    {"origem": None, "destino": "Paranaguá/PR"},
])
def test_payload_invalido(dados):
    with pytest.raises(PayloadInvalido):
        validar_payload(dados)
