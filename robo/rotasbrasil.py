"""
Consulta do pedágio no site público rotasbrasil.com.br via Selenium.

Mudanças em relação à versão original:
  * o driver é criado DENTRO do try e `driver.quit()` roda no `finally` sempre que ele existir
    (no original, uma falha ao criar o driver subia sem tratamento);
  * falha do XPath vira `ExtracaoFalhou`, com mensagem que diz o que olhar (layout do site),
    em vez de um erro genérico;
  * se o XPath casar com mais de um elemento, isso fica registrado no log;
  * nada de `webdriver_manager` / `executable_path`: o Selenium 4.6+ resolve o chromedriver
    sozinho (Selenium Manager);
  * os seletores da página (site público) ficam todos em `robo/seletores.py`.
"""
from __future__ import annotations

import logging
import time

from selenium import webdriver
from selenium.common.exceptions import TimeoutException, WebDriverException
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

from robo.seletores import (
    ID_BOTAO_CALCULAR,
    ID_CAMPO_CHEGADA,
    ID_CAMPO_PARTIDA,
    URL_SITE,
    XPATH_EIXOS,
    XPATH_RESULTADO,
    XPATH_VEICULO_CAMINHAO,
)

log = logging.getLogger("robo.rotasbrasil")

EIXOS = "9"  # caminhão de 9 eixos — parte da regra do PPT Pedágio


class ExtracaoFalhou(RuntimeError):
    """A página carregou, mas o valor não foi encontrado onde o robô espera."""


class SiteIndisponivel(RuntimeError):
    """Timeout de carregamento / navegador não abriu."""


def _novo_driver(headless: bool) -> webdriver.Chrome:
    opcoes = webdriver.ChromeOptions()
    opcoes.page_load_strategy = "normal"  # corrige travamento observado com outras estratégias
    if headless:
        opcoes.add_argument("--headless=new")
    return webdriver.Chrome(options=opcoes)


def _digitar_endereco(driver, wait, id_campo: str, texto: str) -> None:
    campo = wait.until(EC.element_to_be_clickable((By.ID, id_campo)))
    campo.send_keys(texto)
    time.sleep(2)
    campo.send_keys(Keys.ARROW_DOWN)
    time.sleep(0.5)
    campo.send_keys(Keys.ENTER)


def consultar_pedagio(origem_busca: str, destino_busca: str, *, timeout: int = 15,
                      headless: bool = False) -> str:
    """Devolve o texto bruto do valor total de pedágio (ex.: 'R$ 1.234,56')."""
    driver = None
    try:
        try:
            driver = _novo_driver(headless)
        except WebDriverException as erro:
            raise SiteIndisponivel("Não foi possível abrir o Chrome.") from erro

        wait = WebDriverWait(driver, timeout)
        driver.get(URL_SITE)
        if not headless:
            driver.maximize_window()

        _digitar_endereco(driver, wait, ID_CAMPO_PARTIDA, origem_busca)
        _digitar_endereco(driver, wait, ID_CAMPO_CHEGADA, destino_busca)

        time.sleep(1)
        btn_caminhao = wait.until(EC.presence_of_element_located(
            (By.XPATH, XPATH_VEICULO_CAMINHAO)))
        driver.execute_script("arguments[0].click();", btn_caminhao)
        time.sleep(1.5)
        btn_eixos = wait.until(EC.presence_of_element_located(
            (By.XPATH, XPATH_EIXOS.format(eixos=EIXOS))))
        driver.execute_script("arguments[0].click();", btn_eixos)
        time.sleep(1)

        driver.execute_script("arguments[0].click();", driver.find_element(By.ID, ID_BOTAO_CALCULAR))
        time.sleep(3)

        try:
            elemento = WebDriverWait(driver, timeout).until(
                EC.presence_of_element_located((By.XPATH, XPATH_RESULTADO)))
        except TimeoutException as erro:
            raise ExtracaoFalhou(
                "O valor do pedágio não apareceu no XPath esperado. Rota sem resultado ou o "
                "layout do rotasbrasil mudou — conferir XPATH_RESULTADO em robo/seletores.py.") from erro

        casados = len(driver.find_elements(By.XPATH, XPATH_RESULTADO))
        if casados > 1:
            log.warning("XPath do resultado casou %d elementos; usando o primeiro. "
                        "Conferir se o layout do site mudou.", casados)

        return driver.execute_script("return arguments[0].innerText;", elemento)

    except TimeoutException as erro:
        raise SiteIndisponivel("O site demorou demais para responder.") from erro
    finally:
        if driver is not None:
            try:
                driver.quit()
            except Exception:  # noqa: BLE001 — encerrar o navegador nunca pode mascarar o erro real
                log.exception("Falha ao encerrar o Chrome.")
