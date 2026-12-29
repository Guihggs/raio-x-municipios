"""Camada bronze: baixa os dados do IBGE e guarda como vieram (valores em texto)."""
import gzip
import json
import logging
import ssl
import time
from collections.abc import Callable
from functools import partial
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter

from . import config

log = logging.getLogger(__name__)


class _AdaptadorIBGE(HTTPAdapter):
    """Aceita a renegociação TLS antiga usada por servidores do governo.

    O certificado continua sendo verificado normalmente.
    """

    def init_poolmanager(self, *args, **kwargs):
        contexto = ssl.create_default_context()
        contexto.options |= 0x4  # OP_LEGACY_SERVER_CONNECT
        kwargs["ssl_context"] = contexto
        return super().init_poolmanager(*args, **kwargs)


def _sessao() -> requests.Session:
    sessao = requests.Session()
    sessao.mount("https://", _AdaptadorIBGE())
    return sessao


def _baixar(sessao: requests.Session, url: str, tentativas: int = 5):
    for n in range(1, tentativas + 1):
        try:
            resposta = sessao.get(url, timeout=180)
            resposta.raise_for_status()
            return resposta.json()
        except (requests.RequestException, ValueError) as erro:
            if n == tentativas:
                raise RuntimeError(f"Falha ao baixar {url}") from erro
            espera = 2**n
            log.warning("Tentativa %d falhou (%s). Nova tentativa em %ds", n, erro, espera)
            time.sleep(espera)


def normalizar_sidra(resposta: list[dict]) -> list[dict]:
    """Converte a resposta do SIDRA em linhas simples.

    A primeira linha é o cabeçalho. A posição das dimensões (D1, D2...) muda de
    tabela para tabela, então as colunas são achadas pelo nome e não pela ordem.
    """
    cabecalho, *linhas = resposta
    chave = {nome: k for k, nome in cabecalho.items()}
    municipio, variavel, ano = (
        chave["Município (Código)"], chave["Variável (Código)"], chave["Ano (Código)"],
    )
    esgoto = chave.get("Tipo de esgotamento sanitário (Código)")
    return [
        {
            "cod_municipio": linha[municipio],
            "variavel": linha[variavel],
            "ano": linha[ano],
            "categoria": linha[esgoto] if esgoto else None,
            "valor": linha["V"],
        }
        for linha in linhas
    ]


def normalizar_municipios(resposta: list[dict]) -> list[dict]:
    """Achata a hierarquia município -> UF -> região."""
    saida = []
    for m in resposta:
        # Municípios novos podem vir sem microrregião (divisão antiga do IBGE)
        if m.get("microrregiao"):
            uf = m["microrregiao"]["mesorregiao"]["UF"]
        else:
            uf = m["regiao-imediata"]["regiao-intermediaria"]["UF"]
        saida.append({
            "cod_municipio": str(m["id"]), "municipio": m["nome"],
            "uf": uf["sigla"], "estado": uf["nome"], "regiao": uf["regiao"]["nome"],
        })
    return saida


def _gravar(caminho, linhas):
    caminho.parent.mkdir(parents=True, exist_ok=True)
    temporario = caminho.with_suffix(".tmp")
    with gzip.open(temporario, "wt", encoding="utf-8") as f:
        for linha in linhas:
            f.write(json.dumps(linha, ensure_ascii=False) + "\n")
    temporario.replace(caminho)


def _obter(destino: Path, forcar: bool, baixar: Callable[[], None]) -> None:
    """Baixa um arquivo da bronze, reaproveitando o que já existe.

    Numa atualização forçada, se o IBGE falhar, fica valendo o arquivo anterior.
    """
    if destino.exists() and not forcar:
        return
    log.info("Baixando %s", destino.name)
    try:
        baixar()
    except RuntimeError:
        if not destino.exists():
            raise
        log.warning("Sem resposta do IBGE: mantendo %s da última carga", destino.name)


def executar(forcar: bool = False) -> None:
    sessao = _sessao()

    def municipios(destino):
        _gravar(destino, normalizar_municipios(
            _baixar(sessao, f"{config.API_SERVICOS}/v1/localidades/municipios")))

    def tabela(destino, consulta):
        _gravar(destino, normalizar_sidra(_baixar(sessao, f"{config.API_SIDRA}/{consulta}")))

    def malha(destino):
        dados = _baixar(sessao, f"{config.API_SERVICOS}/v3/malhas/paises/BR"
                        "?intrarregiao=municipio&qualidade=minima&formato=application/json")
        destino.write_text(json.dumps(dados, separators=(",", ":")), encoding="utf-8")

    destino = config.BRONZE / "municipios.jsonl.gz"
    _obter(destino, forcar, partial(municipios, destino))
    for nome, consulta in config.TABELAS.items():
        destino = config.BRONZE / "sidra" / f"{nome}.jsonl.gz"
        _obter(destino, forcar, partial(tabela, destino, consulta))
    destino = config.BRONZE / "malha.json"
    _obter(destino, forcar, partial(malha, destino))
