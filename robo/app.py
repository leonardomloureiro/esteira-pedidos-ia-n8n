"""
API HTTP do robô de pedágio (Flask).

O n8n chama POST /calcular_pedagio através de um túnel HTTPS. Diferenças para a versão
original, que aceitava qualquer chamada vinda do túnel:

  * autenticação obrigatória: header `X-Api-Token`, comparado com `hmac.compare_digest`
    contra o token que vem do Cofre do Windows / .env (nunca do código);
  * o servidor escuta só em 127.0.0.1 — o único caminho de fora é o túnel;
  * corpo limitado (MAX_CONTENT_LENGTH), JSON validado campo a campo, campos extras recusados;
  * uma consulta por vez (lock): chamadas simultâneas não abrem vários Chromes;
  * respostas de erro com código e mensagem curta — stack trace só no log do servidor,
    referenciado por um id de correlação.
"""
from __future__ import annotations

import hmac
import logging
import threading
import uuid
from typing import Callable

from flask import Flask, jsonify, request
from werkzeug.exceptions import HTTPException

from robo.pedagio import (PayloadInvalido, ValorInvalido, calcular_ppt_pedagio,
                          limpar_valor_reais, validar_payload)

log = logging.getLogger("robo.app")

HEADER_TOKEN = "X-Api-Token"
TAMANHO_MAXIMO_TOKEN = 256
TAMANHO_MINIMO_TOKEN = 32
LIMITE_CORPO_BYTES = 2 * 1024
ESPERA_FILA_SEGUNDOS = 90

Consultor = Callable[[str, str], str]


def _erro(http: int, codigo: str, mensagem: str, **extra):
    corpo = {"status": "erro", "codigo": codigo, "mensagem": mensagem}
    corpo.update(extra)
    return jsonify(corpo), http


def token_valido(recebido: str | None, esperado: str) -> bool:
    """Comparação em tempo constante. Token ausente/vazio/grande demais é sempre inválido."""
    if not recebido or not esperado or len(recebido) > TAMANHO_MAXIMO_TOKEN:
        return False
    return hmac.compare_digest(recebido.encode("utf-8"), esperado.encode("utf-8"))


def criar_app(token: str, consultar: Consultor | None = None,
              espera_fila: float = ESPERA_FILA_SEGUNDOS) -> Flask:
    """Fábrica da aplicação. `consultar` é injetável para os testes rodarem sem navegador."""
    if not token or len(token) < TAMANHO_MINIMO_TOKEN:
        raise ValueError(f"ROBO_API_TOKEN ausente ou curto (mínimo {TAMANHO_MINIMO_TOKEN} caracteres).")

    if consultar is None:
        from robo.rotasbrasil import consultar_pedagio
        consultar = consultar_pedagio

    from robo.rotasbrasil import ExtracaoFalhou, SiteIndisponivel

    app = Flask(__name__)
    app.config.update(MAX_CONTENT_LENGTH=LIMITE_CORPO_BYTES, PROPAGATE_EXCEPTIONS=False)
    app.json.ensure_ascii = False
    trava = threading.Lock()

    @app.errorhandler(HTTPException)
    def _http(e: HTTPException):
        codigos = {404: "rota_inexistente", 405: "metodo_nao_permitido", 413: "corpo_grande_demais"}
        return _erro(e.code or 500, codigos.get(e.code, "erro_http"), e.name)

    @app.errorhandler(Exception)
    def _inesperado(e: Exception):
        ref = uuid.uuid4().hex[:12]
        log.exception("Erro inesperado [ref=%s]", ref)
        return _erro(500, "erro_interno", "Erro interno no robô.", ref=ref)

    @app.post("/calcular_pedagio")
    def calcular_pedagio():
        # 1. autenticação ANTES de olhar o corpo
        if not token_valido(request.headers.get(HEADER_TOKEN), token):
            log.warning("Chamada recusada: token ausente ou inválido (origem %s).", request.remote_addr)
            return _erro(401, "nao_autorizado", "Token ausente ou inválido.")

        # 2. corpo: tamanho (Flask devolve 413 pelo MAX_CONTENT_LENGTH) e tipo
        if not request.is_json:
            return _erro(415, "tipo_nao_suportado", "Envie Content-Type: application/json.")
        dados = request.get_json(silent=True)
        if dados is None:
            return _erro(400, "json_invalido", "Corpo não é um JSON válido.")

        # 3. validação de negócio da entrada
        try:
            origem, destino = validar_payload(dados)
        except PayloadInvalido as e:
            return _erro(400, "payload_invalido", str(e))

        # 4. uma consulta por vez
        if not trava.acquire(timeout=espera_fila):
            return _erro(503, "ocupado", "Robô ocupado com outra consulta. Tente de novo.")
        try:
            log.info("Consulta de pedágio: %s -> %s", origem, destino)
            try:
                texto = consultar(origem, destino)
            except ExtracaoFalhou as e:
                log.error("Extração falhou: %s", e)
                return _erro(502, "extracao_falhou", str(e))
            except SiteIndisponivel as e:
                log.error("Site indisponível: %s", e)
                return _erro(504, "site_indisponivel", str(e))
        finally:
            trava.release()

        # 5. valor -> PPT (regra de negócio em robo/pedagio.py)
        try:
            valor = limpar_valor_reais(texto)
            ppt = calcular_ppt_pedagio(valor)
        except ValorInvalido as e:
            log.error("Valor extraído inválido: %s", e)
            return _erro(502, "valor_invalido", "O texto lido no site não é um valor de pedágio válido.")

        log.info("Pedágio %.2f -> PPT %.2f", valor, ppt)
        return jsonify({"status": "sucesso", "ppt_pedagio": ppt, "valor_pedagio": valor}), 200

    return app
