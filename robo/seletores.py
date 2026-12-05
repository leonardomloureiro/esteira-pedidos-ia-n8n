"""
Seletores de tela do site PÚBLICO rotasbrasil.com.br, usados por `robo/rotasbrasil.py`.

Não identificam nenhum sistema interno: são ids/classes da página pública de cálculo de rota,
que qualquer pessoa vê no navegador. Ficam num lugar só porque o site é de terceiro e pode mudar
de layout sem aviso — quando a extração quebrar (`ExtracaoFalhou`), é aqui que se confere.
"""

URL_SITE = "https://rotasbrasil.com.br/"

# Campos de endereço (autocomplete do site)
ID_CAMPO_PARTIDA = "txtEnderecoPartida"
ID_CAMPO_CHEGADA = "txtEnderecoChegada"

# Tipo de veículo e quantidade de eixos
XPATH_VEICULO_CAMINHAO = "//div[contains(@class, 'icon-veiculo') and contains(@class, 'caminhao')]"
XPATH_EIXOS = "//div[contains(@class, 'eixoDiv') and @eixoid='{eixos}']"  # preencher com .format(eixos=...)

# Botão de calcular
ID_BOTAO_CALCULAR = "btnSubmit"

# Valor total de pedágio no resultado
XPATH_RESULTADO = "//span[contains(@class, 'nowrap') and contains(., '=')]/b"
