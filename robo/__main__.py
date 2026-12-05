"""
Sobe o robô de pedágio:  python -m robo   (na raiz do repositório)

Ordem de carga dos segredos: .env (robo/.env) → Cofre do Windows para o que ficou vazio.
"""
from __future__ import annotations

import logging
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

PASTA = Path(__file__).resolve().parent
HOST = "127.0.0.1"  # fixo: o acesso de fora é só pelo túnel, nunca pela rede local


def _configurar_log() -> None:
    pasta_logs = PASTA.parent / "logs"
    pasta_logs.mkdir(exist_ok=True)
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        handlers=[logging.StreamHandler(), logging.FileHandler(pasta_logs / "robo.log", encoding="utf-8")],
    )


def main() -> int:
    for fluxo in (sys.stdout, sys.stderr):
        try:
            fluxo.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    load_dotenv(PASTA / ".env")
    from robo import cofre
    do_cofre = cofre.carregar()  # DEPOIS do load_dotenv: só preenche o que o .env deixou vazio

    _configurar_log()
    log = logging.getLogger("robo")
    if do_cofre:
        log.info("Segredos lidos do Cofre do Windows: %s", ", ".join(do_cofre))

    token = os.environ.get("ROBO_API_TOKEN", "").strip()
    porta = int(os.environ.get("ROBO_PORTA", "5000"))
    headless = os.environ.get("ROBO_HEADLESS", "0") == "1"

    from functools import partial
    from robo.app import criar_app
    from robo.rotasbrasil import consultar_pedagio

    try:
        app = criar_app(token, consultar=partial(consultar_pedagio, headless=headless))
    except ValueError as e:
        log.error("%s Rode: python -m robo.cofre gerar-token ROBO_API_TOKEN", e)
        return 1

    log.info("Robô de pedágio ouvindo em http://%s:%d (debug desligado)", HOST, porta)
    app.run(host=HOST, port=porta, debug=False, threaded=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
