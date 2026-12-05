"""
Regras puras do robô de pedágio — sem navegador, sem rede, sem Flask.

Tudo aqui é testável offline (ver testes/test_pedagio.py). A parte que abre o navegador
fica em rotasbrasil.py; a parte HTTP fica em app.py.
"""
from __future__ import annotations

import re

# ---------------------------------------------------------------------------
# REGRA DE NEGÓCIO FECHADA — não alterar sem autorização do dono do processo.
# O PPT Pedágio é o valor total de pedágio da rota (caminhão de 9 eixos) dividido por 50.
# O 50 não é detalhe de implementação: se a configuração da frota mudar, é aqui que se mexe,
# e a mudança passa pela mesma aprovação de qualquer regra de negócio.
# ---------------------------------------------------------------------------
DIVISOR_PPT = 50

# Faixa de sanidade para o valor lido do site. Um XPath que casa com o elemento errado
# costuma devolver um número fora de qualquer pedágio real; aqui ele vira erro explícito
# em vez de um PPT falso com aparência normal. Ajuste se a operação tiver rotas mais caras.
VALOR_MAXIMO_PLAUSIVEL = 50_000.00

TAMANHO_MAXIMO_CAMPO = 80

MAPA_UF = {
    "AC": "Acre", "AL": "Alagoas", "AP": "Amapá", "AM": "Amazonas", "BA": "Bahia",
    "CE": "Ceará", "DF": "Distrito Federal", "ES": "Espírito Santo", "GO": "Goiás",
    "MA": "Maranhão", "MT": "Mato Grosso", "MS": "Mato Grosso do Sul", "MG": "Minas Gerais",
    "PA": "Pará", "PB": "Paraíba", "PR": "Paraná", "PE": "Pernambuco", "PI": "Piauí",
    "RJ": "Rio de Janeiro", "RN": "Rio Grande do Norte", "RS": "Rio Grande do Sul",
    "RO": "Rondônia", "RR": "Roraima", "SC": "Santa Catarina", "SP": "São Paulo",
    "SE": "Sergipe", "TO": "Tocantins",
}

CAMPOS_ACEITOS = {"origem", "destino"}

# Nome de cidade: letras (com acento), espaço, hífen, apóstrofo e ponto.
_RX_CIDADE = re.compile(r"^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ .'\-]*$")
# "1.234,56" | "1234,56" | "1234" | "0,00"
_RX_REAIS = re.compile(r"^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$")


class PayloadInvalido(ValueError):
    """Entrada rejeitada. A mensagem é segura para devolver ao chamador."""


class ValorInvalido(ValueError):
    """O texto extraído do site não é um valor em reais plausível."""


def montar_busca(cidade_uf: str, campo: str = "local") -> str:
    """'Rio Claro/SP' -> 'Rio Claro, São Paulo' (formato que o autocomplete do site entende)."""
    if not isinstance(cidade_uf, str):
        raise PayloadInvalido(f"'{campo}' deve ser texto no formato Cidade/UF.")
    texto = " ".join(cidade_uf.split())
    if not texto:
        raise PayloadInvalido(f"'{campo}' está vazio.")
    if len(texto) > TAMANHO_MAXIMO_CAMPO:
        raise PayloadInvalido(f"'{campo}' passa de {TAMANHO_MAXIMO_CAMPO} caracteres.")
    if texto.count("/") != 1:
        raise PayloadInvalido(f"'{campo}' deve estar no formato Cidade/UF.")
    cidade, uf = (parte.strip() for parte in texto.split("/"))
    uf = uf.upper()
    if uf not in MAPA_UF:
        raise PayloadInvalido(f"'{campo}': UF '{uf}' inexistente.")
    if not cidade or not _RX_CIDADE.match(cidade):
        raise PayloadInvalido(f"'{campo}': nome de cidade inválido.")
    return f"{cidade}, {MAPA_UF[uf]}"


def validar_payload(dados: object) -> tuple[str, str]:
    """Valida o JSON recebido do n8n e devolve (origem_busca, destino_busca)."""
    if not isinstance(dados, dict):
        raise PayloadInvalido("O corpo deve ser um objeto JSON.")
    extras = set(dados) - CAMPOS_ACEITOS
    if extras:
        raise PayloadInvalido(f"Campos não aceitos: {', '.join(sorted(extras))}.")
    faltando = CAMPOS_ACEITOS - set(dados)
    if faltando:
        raise PayloadInvalido(f"Campos obrigatórios ausentes: {', '.join(sorted(faltando))}.")
    return montar_busca(dados["origem"], "origem"), montar_busca(dados["destino"], "destino")


def limpar_valor_reais(texto: str) -> float:
    """'R$ 1.234,56' -> 1234.56. Qualquer coisa que não seja um valor em reais vira ValorInvalido."""
    if not isinstance(texto, str):
        raise ValorInvalido("Valor extraído não é texto.")
    limpo = texto.replace("R$", "").replace(" ", " ").strip()
    limpo = limpo.replace(" ", "")
    if not _RX_REAIS.match(limpo):
        raise ValorInvalido(f"Texto extraído não é um valor em reais: {texto!r}")
    valor = float(limpo.replace(".", "").replace(",", "."))
    if valor > VALOR_MAXIMO_PLAUSIVEL:
        raise ValorInvalido(f"Valor de pedágio fora da faixa plausível: {valor:.2f}")
    return valor


def calcular_ppt_pedagio(valor_pedagio: float) -> float:
    """PPT Pedágio = valor do pedágio / DIVISOR_PPT, arredondado em 2 casas (mesma regra do original)."""
    if valor_pedagio < 0:
        raise ValorInvalido("Valor de pedágio negativo.")
    return round(valor_pedagio / DIVISOR_PPT, 2)
