"""Fontes, códigos do SIDRA e caminhos do projeto."""
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
BRONZE = RAIZ / "data" / "bronze"
PRATA = RAIZ / "data" / "prata"
OURO = RAIZ / "data" / "ouro"
SITE = RAIZ / "docs" / "dados"

API_SIDRA = "https://apisidra.ibge.gov.br/values"
API_SERVICOS = "https://servicodados.ibge.gov.br/api"

ANO_CENSO = 2022
ANOS_PIB = range(2002, 2024)

# Cada tabela vira um arquivo bronze. O SIDRA limita a 50 mil valores por
# consulta, por isso o PIB (5 variáveis x 5,5 mil municípios) vai ano a ano.
TABELAS = {
    "populacao": "t/4709/n6/all/v/93,5936,10605/p/2022",
    "alfabetizacao": "t/9543/n6/all/v/2513/p/2022/c2/6794/c86/95251/c287/100362",
    "rendimento": "t/10295/n6/all/v/13431/p/2022/c2/6794/c86/95251/c58/95253",
    "esgoto": "t/6805/n6/all/v/381/p/2022/c11558/46292,46290,72112",
    **{f"pib_{ano}": f"t/5938/n6/all/v/37,513,517,6575,525/p/{ano}" for ano in ANOS_PIB},
}

# Código da variável no SIDRA -> nome da coluna
VARIAVEIS_CENSO = {
    "93": "populacao",
    "5936": "variacao_pop",
    "10605": "crescimento",
    "2513": "alfabetizacao",
    "13431": "rendimento",
}
SETORES = {
    "513": "Agropecuária",
    "517": "Indústria",
    "6575": "Serviços",
    "525": "Administração pública",
}
VAR_PIB = "37"
VAR_DOMICILIOS = "381"
ESGOTO_TOTAL = "46292"
ESGOTO_ADEQUADO = ["46290", "72112"]  # rede geral/pluvial + fossa séptica não ligada à rede
