"""
COFRE — o token do robô no Cofre de Credenciais do Windows, e não em texto no .env.

Como funciona
  · O robô lê o .env normalmente (load_dotenv). Logo DEPOIS, `carregar()` preenche, a partir
    do Cofre, toda chave secreta que estiver VAZIA no .env. Nada mais no código muda.
  · O Cofre é o "Gerenciador de Credenciais" do Windows (Painel de Controle → Gerenciador de
    Credenciais → Credenciais do Windows), protegido pelo login do Windows do usuário.
    Os itens aparecem como "Esteira Pedidos - Robo Pedagio" / "<CHAVE>".

Uso (no terminal, na raiz do repositório):
    python -m robo.cofre gerar-token ROBO_API_TOKEN   # gera token forte, grava no Cofre e mostra UMA vez
    python -m robo.cofre definir ROBO_API_TOKEN       # grava/troca (pede sem mostrar na tela)
    python -m robo.cofre migrar                       # move segredos do .env para o Cofre e apaga do .env
    python -m robo.cofre listar                       # mostra o que está no Cofre (sem o valor)
"""
from __future__ import annotations

import os
import secrets
import sys
from pathlib import Path

SERVICO = "Esteira Pedidos - Robo Pedagio"
PASTA = Path(__file__).resolve().parent

# Chaves que são segredo. Configuração não secreta (porta, headless) continua no .env.
SEGREDOS = ["ROBO_API_TOKEN"]


def _arquivo_env() -> Path:
    return PASTA / ".env"


def carregar() -> list[str]:
    """Preenche os.environ com o Cofre para cada chave secreta vazia. Devolve as que vieram do Cofre."""
    try:
        import keyring
    except ImportError:
        return []
    vieram = []
    for chave in SEGREDOS:
        if os.environ.get(chave, "").strip():
            continue  # ainda está no .env: vale o .env
        try:
            valor = keyring.get_password(SERVICO, chave)
        except Exception:  # noqa: BLE001 — Cofre indisponível: segue com o que tiver
            valor = None
        if valor:
            os.environ[chave] = valor
            vieram.append(chave)
    return vieram


def _migrar() -> int:
    import keyring
    from dotenv import dotenv_values
    env = _arquivo_env()
    if not env.exists():
        print("Não há .env nesta pasta — nada a migrar.")
        return 0
    valores = dotenv_values(env)
    movidas = []
    for chave in SEGREDOS:
        valor = (valores.get(chave) or "").strip()
        if not valor:
            continue
        keyring.set_password(SERVICO, chave, valor)
        if keyring.get_password(SERVICO, chave) != valor:
            print(f"✖ {chave}: o Cofre não devolveu o mesmo valor — o .env NÃO foi alterado.")
            return 1
        movidas.append(chave)
    if not movidas:
        print("Nada a migrar: as chaves secretas já estão vazias no .env.")
        return 0
    novas = []
    for linha in env.read_text(encoding="utf-8").splitlines():
        nome = linha.split("=", 1)[0].strip()
        if nome in movidas and "=" in linha and not linha.lstrip().startswith("#"):
            novas.append(f"{nome}=")
        else:
            novas.append(linha)
    env.write_text("\n".join(novas) + "\n", encoding="utf-8")
    print(f"✔ {len(movidas)} segredo(s) movido(s) para o Cofre e apagado(s) do .env: {', '.join(movidas)}")
    return 0


def _definir(chave: str) -> int:
    import getpass
    import keyring
    if chave not in SEGREDOS:
        print(f"✖ {chave} não é uma chave secreta deste robô. Válidas: {', '.join(SEGREDOS)}")
        return 1
    valor = getpass.getpass(f"Novo valor para {chave} (não aparece na tela): ").strip()
    if not valor:
        print("Nada digitado — nada mudou.")
        return 1
    keyring.set_password(SERVICO, chave, valor)
    print(f"✔ {chave} gravada no Cofre.")
    return 0


def _gerar(chave: str) -> int:
    import keyring
    if chave not in SEGREDOS:
        print(f"✖ {chave} não é uma chave secreta deste robô. Válidas: {', '.join(SEGREDOS)}")
        return 1
    valor = secrets.token_urlsafe(48)
    keyring.set_password(SERVICO, chave, valor)
    print(f"✔ {chave} gerada e gravada no Cofre.")
    print("Cole o valor abaixo na credencial 'Header Auth' do n8n (header X-Api-Token).")
    print("Ele não será mostrado de novo:\n")
    print(valor)
    return 0


def _listar() -> int:
    import keyring
    for chave in SEGREDOS:
        v = keyring.get_password(SERVICO, chave)
        print(f"  {chave:20} {'no Cofre (' + str(len(v)) + ' caracteres)' if v else '— não está no Cofre'}")
    return 0


if __name__ == "__main__":
    for fluxo in (sys.stdout, sys.stderr):
        try:
            fluxo.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "migrar":
        sys.exit(_migrar())
    if cmd == "definir" and len(sys.argv) > 2:
        sys.exit(_definir(sys.argv[2]))
    if cmd == "gerar-token" and len(sys.argv) > 2:
        sys.exit(_gerar(sys.argv[2]))
    if cmd == "listar":
        sys.exit(_listar())
    print(__doc__)
