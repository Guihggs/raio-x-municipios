"""Exporta a camada ouro em JSON compacto para o site."""
import json
import shutil
from datetime import date

from . import config
from .transformar import INDICADORES

CASAS = {"rendimento": 0, "pib_per_capita": 0, "alfabetizacao": 1, "esgoto": 1,
         "crescimento": 2, "populacao": 0}


def _arredondar(valor, casas):
    if valor is None:
        return None
    return round(valor, casas) if casas else int(round(valor))


def _gravar(nome, conteudo):
    (config.SITE / nome).write_text(
        json.dumps(conteudo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def executar(ouro: dict, ficticio: bool = False) -> None:
    config.SITE.mkdir(parents=True, exist_ok=True)

    linhas = ouro["municipios"].orderBy("municipio", "uf").collect()
    colunas = {c: [l[c] for l in linhas] for c in ("cod_municipio", "municipio", "uf", "regiao", "setor")}
    for c in INDICADORES:
        colunas[c] = [_arredondar(l[c], CASAS[c]) for l in linhas]
        colunas[f"pct_{c}"] = [_arredondar(l[f"pct_{c}"], 1) for l in linhas]
    _gravar("municipios.json", colunas)

    # O site referencia município pela posição na lista, que é menor que o código
    indice = {l["cod_municipio"]: i for i, l in enumerate(linhas)}
    concentracao = [
        {
            "ano": l["ano"],
            "municipios_metade_pib": l["municipios_metade_pib"],
            "total_municipios": l["total_municipios"],
            "lista": [[indice[m["cod_municipio"]], round(100 * m["fatia"], 2)] for m in l["lista"]],
        }
        for l in ouro["concentracao"].collect()
    ]

    _gravar("resumo.json", {
        "atualizado_em": date.today().isoformat(),
        "ficticio": ficticio,
        "brasil": ouro["brasil"],
        "volumes": ouro["volumes"],
        "concentracao": concentracao,
        "ufs": [l.asDict() for l in ouro["ufs"].collect()],
    })
    shutil.copy(config.BRONZE / "malha.json", config.SITE / "malha.json")
