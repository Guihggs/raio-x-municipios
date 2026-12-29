"""Camadas prata e ouro em PySpark."""
from pyspark.sql import DataFrame, SparkSession, Window
from pyspark.sql import functions as F
from pyspark.sql.types import StringType, StructField, StructType

from . import config

ESQUEMA_SIDRA = StructType([
    StructField(c, StringType()) for c in ("cod_municipio", "variavel", "ano", "categoria", "valor")
])
ESQUEMA_MUNICIPIOS = StructType([
    StructField(c, StringType()) for c in ("cod_municipio", "municipio", "uf", "estado", "regiao")
])
INDICADORES = ["rendimento", "pib_per_capita", "alfabetizacao", "esgoto", "crescimento", "populacao"]


def criar_spark() -> SparkSession:
    return (
        SparkSession.builder.appName("raio-x-municipios").master("local[*]")
        .config("spark.sql.shuffle.partitions", "8")
        .config("spark.ui.enabled", "false")
        .getOrCreate()
    )


# ---------------------------------------------------------------- prata

def limpar_sidra(bruto: DataFrame) -> DataFrame:
    """Tipa os dados e trata os símbolos do IBGE.

    "-" significa zero absoluto. "..", "..." e "X" são dados inexistentes,
    não disponíveis ou sob sigilo, e viram nulo em vez de zero.
    """
    numero = F.regexp_extract("valor", r"^-?\d+(\.\d+)?$", 0)
    return bruto.select(
        "cod_municipio", "variavel", F.col("ano").cast("int").alias("ano"), "categoria",
        F.when(F.col("valor") == "-", F.lit(0.0))
        .when(numero != "", numero.cast("double")).alias("valor"),
    )


# ----------------------------------------------------------------- ouro

def indicadores_censo(sidra: DataFrame) -> DataFrame:
    """Uma linha por município, uma coluna por variável do Censo."""
    nomes = F.create_map(*[F.lit(x) for par in config.VARIAVEIS_CENSO.items() for x in par])
    return (
        sidra.where(F.col("variavel").isin(list(config.VARIAVEIS_CENSO)))
        .withColumn("indicador", nomes[F.col("variavel")])
        .groupBy("cod_municipio")
        .pivot("indicador", list(config.VARIAVEIS_CENSO.values()))
        .agg(F.first("valor"))
    )


def cobertura_esgoto(sidra: DataFrame) -> DataFrame:
    """% de domicílios com rede geral ou fossa séptica."""
    dom = sidra.where(F.col("variavel") == config.VAR_DOMICILIOS)
    adequado = F.sum(F.when(F.col("categoria").isin(config.ESGOTO_ADEQUADO), F.col("valor")))
    total = F.max(F.when(F.col("categoria") == config.ESGOTO_TOTAL, F.col("valor")))
    return dom.groupBy("cod_municipio").agg((100 * adequado / total).alias("esgoto"))


def setor_dominante(sidra: DataFrame) -> DataFrame:
    """Setor com maior valor adicionado no último ano em que o IBGE abriu o dado."""
    nomes = F.create_map(*[F.lit(x) for par in config.SETORES.items() for x in par])
    setores = sidra.where(F.col("variavel").isin(list(config.SETORES)) & F.col("valor").isNotNull())
    ordem = Window.partitionBy("cod_municipio").orderBy(F.desc("ano"), F.desc("valor"))
    return (
        setores.withColumn("posicao", F.row_number().over(ordem)).where("posicao = 1")
        .select("cod_municipio", nomes[F.col("variavel")].alias("setor"),
                F.col("ano").alias("ano_setor"))
    )


def montar_municipios(municipios: DataFrame, sidra: DataFrame) -> DataFrame:
    """Tabela final: indicadores e posição (percentil) de cada município no país."""
    pib = (
        sidra.where((F.col("variavel") == config.VAR_PIB) & (F.col("ano") == config.ANO_CENSO))
        .select("cod_municipio", F.col("valor").alias("pib_mil_reais"))
    )
    base = (
        municipios.join(indicadores_censo(sidra), "cod_municipio", "left")
        .join(cobertura_esgoto(sidra), "cod_municipio", "left")
        .join(pib, "cod_municipio", "left")
        .join(setor_dominante(sidra), "cod_municipio", "left")
        # PIB e população do mesmo ano (2022)
        .withColumn("pib_per_capita", F.col("pib_mil_reais") * 1000 / F.col("populacao"))
    )
    for coluna in INDICADORES:
        # Particiona por "é nulo" para que ausentes não entrem no ranking
        ranking = Window.partitionBy(F.col(coluna).isNull()).orderBy(coluna)
        base = base.withColumn(
            f"pct_{coluna}",
            F.when(F.col(coluna).isNotNull(), F.percent_rank().over(ranking) * 100))
    return base


def ranking_pib(sidra: DataFrame) -> DataFrame:
    """Posição e fatia de cada município no PIB do país, ano a ano."""
    pib = sidra.where((F.col("variavel") == config.VAR_PIB) & F.col("valor").isNotNull())
    por_ano = Window.partitionBy("ano")
    do_maior_ao_menor = por_ano.orderBy(F.desc("valor"), "cod_municipio")
    acumulado = do_maior_ao_menor.rowsBetween(Window.unboundedPreceding, Window.currentRow)
    total = F.sum("valor").over(por_ano)
    return pib.select(
        "ano", "cod_municipio",
        F.row_number().over(do_maior_ao_menor).alias("posicao"),
        (F.col("valor") / total).alias("fatia"),
        (F.sum("valor").over(acumulado) / total).alias("fatia_acumulada"),
    )


def concentracao_pib(sidra: DataFrame) -> DataFrame:
    """Quantos e quais municípios bastam para somar metade do PIB, ano a ano."""
    ranking = ranking_pib(sidra)
    # Entra quem ainda não tinha metade antes dele: inclui o município que cruza os 50%
    dentro = F.col("fatia_acumulada") - F.col("fatia") < 0.5 - 1e-12
    return (
        ranking.groupBy("ano")
        .agg(
            F.sum(dentro.cast("int")).alias("municipios_metade_pib"),
            F.count("*").alias("total_municipios"),
            F.sort_array(F.collect_list(
                F.when(dentro, F.struct("posicao", "cod_municipio", "fatia")))).alias("lista"),
        )
        .orderBy("ano")
    )


def resumo_uf(ouro: DataFrame) -> DataFrame:
    """Por UF: % de municípios que perderam população e dispersão dos indicadores."""
    quantis = [
        F.percentile_approx(c, F.array(F.lit(0.1), F.lit(0.5), F.lit(0.9)), 10000).alias(f"q_{c}")
        for c in INDICADORES
    ]
    return ouro.groupBy("uf", "estado", "regiao").agg(
        F.count("*").alias("municipios"),
        (100 * F.avg((F.col("variacao_pop") < 0).cast("int"))).alias("pct_encolheu"),
        *quantis,
    )


def resumo_brasil(ouro: DataFrame) -> dict:
    linha = ouro.agg(
        F.count("*").alias("municipios"),
        F.sum("populacao").alias("populacao"),
        F.sum((F.col("variacao_pop") < 0).cast("int")).alias("encolheram"),
        F.corr(F.log("rendimento"), F.col("alfabetizacao")).alias("corr_renda_alfabetizacao"),
        F.max("ano_setor").alias("ano_setor"),
        *[F.median(c).alias(f"mediana_{c}") for c in INDICADORES],
    ).first()
    return linha.asDict()


def volumes(sidra: DataFrame) -> dict:
    """Tamanho da base, para mostrar no site."""
    return sidra.agg(
        F.count("*").alias("registros"),
        F.sum(F.col("valor").isNull().cast("int")).alias("sem_dado"),
        F.countDistinct("ano").alias("anos"),
    ).first().asDict() | {"consultas": len(config.TABELAS)}


# ------------------------------------------------------------- qualidade

def validar(ouro: DataFrame, minimo_municipios: int) -> None:
    """Interrompe o pipeline se os dados não fizerem sentido."""
    r = ouro.agg(
        F.count("*").alias("linhas"),
        F.countDistinct("cod_municipio").alias("distintos"),
        F.sum((~F.col("alfabetizacao").between(0, 100)).cast("int")).alias("alfab_fora"),
        F.sum((~F.col("esgoto").between(0, 100.0001)).cast("int")).alias("esgoto_fora"),
        *[F.avg(F.col(c).isNull().cast("int")).alias(f"nulos_{c}") for c in INDICADORES],
    ).first()
    problemas = []
    if r["linhas"] != r["distintos"]:
        problemas.append("município duplicado")
    if r["linhas"] < minimo_municipios:
        problemas.append(f"só {r['linhas']} municípios")
    if r["alfab_fora"] or r["esgoto_fora"]:
        problemas.append("percentual fora de 0 a 100")
    problemas += [f"{c} com {r[f'nulos_{c}']:.1%} de nulos" for c in INDICADORES if r[f"nulos_{c}"] > 0.02]
    if problemas:
        raise ValueError("Validação falhou: " + "; ".join(problemas))


def executar(spark: SparkSession, minimo_municipios: int = 5560) -> dict:
    municipios = spark.read.schema(ESQUEMA_MUNICIPIOS).json(str(config.BRONZE / "municipios.jsonl.gz"))
    bruto = spark.read.schema(ESQUEMA_SIDRA).json(str(config.BRONZE / "sidra"))

    limpar_sidra(bruto).write.mode("overwrite").partitionBy("ano").parquet(str(config.PRATA / "sidra"))
    sidra = spark.read.parquet(str(config.PRATA / "sidra"))

    tabelas = {"municipios": montar_municipios(municipios, sidra)}
    tabelas["municipios"].write.mode("overwrite").parquet(str(config.OURO / "municipios"))
    ouro = spark.read.parquet(str(config.OURO / "municipios")).cache()
    validar(ouro, minimo_municipios)

    concentracao, ufs = concentracao_pib(sidra).cache(), resumo_uf(ouro)
    concentracao.write.mode("overwrite").parquet(str(config.OURO / "concentracao_pib"))
    ufs.write.mode("overwrite").parquet(str(config.OURO / "ufs"))
    return {
        "municipios": ouro, "concentracao": concentracao, "ufs": ufs,
        "brasil": resumo_brasil(ouro), "volumes": volumes(sidra),
    }
