# Raio-X dos Municípios

Renda, PIB, alfabetização, esgoto e população de todos os municípios do Brasil em uma página interativa. Você escolhe uma cidade e vê onde ela está em relação às outras.

**Site:** https://guihggs.github.io/raio-x-municipios/

[![Mapa do Brasil por município e indicadores de Brasília](https://guihggs.github.io/raio-x-municipios/capa.png)](https://guihggs.github.io/raio-x-municipios/)

## Perguntas que o projeto responde

- Quantas e quais cidades somam metade do PIB do país, e como isso mudou desde 2002?
- Renda e alfabetização andam juntas?
- Quais estados têm mais municípios perdendo população?
- Quanto os municípios de um mesmo estado diferem entre si?
- Como duas cidades se comparam em cada indicador?

## Arquitetura

```mermaid
flowchart LR
  A[APIs do IBGE] -->|requests| B[Bronze<br>JSON bruto]
  B -->|PySpark| C[Prata<br>Parquet tipado]
  C -->|PySpark| D[Ouro<br>indicadores]
  D -->|validação| E[JSON do site]
  E -->|GitHub Actions| F[GitHub Pages]
```

| Etapa | Arquivo | O que faz |
|---|---|---|
| Bronze | `pipeline/extrair.py` | Baixa os dados com novas tentativas em caso de falha e guarda os valores originais |
| Prata | `pipeline/transformar.py` | Aplica esquema e separa zero (`-`) de dado ausente (`...`, `X`) |
| Ouro | `pipeline/transformar.py` | Cruza as tabelas, calcula rankings, concentração do PIB e resumo por estado |
| Validação | `pipeline/transformar.py` | Cancela a publicação se houver duplicados, nulos demais ou percentuais impossíveis |
| Site | `docs/` | HTML, CSS e JavaScript em módulos, sem bibliotecas. Mapas em canvas e gráficos em SVG |

Em PySpark, o projeto usa window functions (`percent_rank`, `row_number`, soma acumulada), `pivot`, joins, esquema explícito e Parquet particionado por ano.

São cerca de 700 mil registros, um volume que o pandas também processaria. O Spark foi escolhido para praticar um pipeline em camadas que possa crescer para mais anos e tabelas.

## Como rodar

Requisitos: Python 3.10 ou mais novo e Java 17 ou 21. No Windows, use o WSL.

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
python -m pytest tests/test_pipeline.py && npm test   # testes do pipeline e das funções do site
python -m pipeline            # baixa, processa e gera docs/dados
python -m pytest tests/test_site.py                  # testes no navegador (precisa do Chrome)
python -m http.server -d docs # abre em http://localhost:8000
```

Use `python -m pipeline --forcar` para baixar tudo de novo. Se o IBGE não responder, os dados da última carga continuam valendo.

## Testes

Rodam antes de cada publicação. Se um falhar, o site antigo continua no ar.

| O que | Onde |
|---|---|
| Regras do pipeline: símbolos do IBGE, cálculo do PIB, validação | `tests/test_pipeline.py` |
| Busca, ordenação, escalas e CSV | `tests/js/calculo.test.js` |
| Site no Chrome, do celular ao desktop: carregamento, falha de rede, teclado, links, saltos de layout e acessibilidade (WCAG 2.2 AA, com axe) | `tests/test_site.py` |

## Fontes

| Dado | Tabela do SIDRA |
|---|---|
| População e crescimento de 2010 a 2022 | 4709 |
| Alfabetização, 15 anos ou mais | 9543 |
| Rendimento domiciliar por pessoa | 10295 |
| Esgotamento sanitário | 6805 |
| PIB dos Municípios, 2002 a 2023 | 5938 |

Municípios e mapa vêm da API de serviços de dados do IBGE.

## Cuidados com os números

- O PIB por habitante usa PIB e população de 2022.
- O setor dominante usa o último ano em que o IBGE publicou o valor por setor.
- "Esgoto" soma domicílios com rede geral, pluvial ou fossa séptica.
- A correlação entre renda e alfabetização não prova causa.

## Licença

Código sob licença MIT. Os dados são do IBGE. A fonte Archivo usa a licença SIL OFL.
