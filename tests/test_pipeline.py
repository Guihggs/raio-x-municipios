import pytest

from pipeline import extrair
from pipeline import transformar as t


@pytest.fixture(scope="session")
def spark():
    s = t.criar_spark()
    s.sparkContext.setLogLevel("ERROR")
    yield s
    s.stop()


def sidra(spark, linhas):
    return t.limpar_sidra(spark.createDataFrame(linhas, t.ESQUEMA_SIDRA))


def test_normaliza_pelo_nome_da_dimensao_e_nao_pela_ordem():
    resposta = [
        {"V": "Valor", "D1C": "Variável (Código)", "D2C": "Ano (Código)", "D3C": "Município (Código)"},
        {"V": "10", "D1C": "93", "D2C": "2022", "D3C": "5300108"},
    ]
    assert extrair.normalizar_sidra(resposta) == [
        {"cod_municipio": "5300108", "variavel": "93", "ano": "2022", "categoria": None, "valor": "10"}]


def test_municipio_novo_sem_microrregiao():
    uf = {"sigla": "MT", "nome": "Mato Grosso", "regiao": {"nome": "Centro-Oeste"}}
    m = {"id": 1, "nome": "Novo", "microrregiao": None,
         "regiao-imediata": {"regiao-intermediaria": {"UF": uf}}}
    assert extrair.normalizar_municipios([m])[0]["uf"] == "MT"


def test_simbolos_do_ibge(spark):
    valores = ["-", "...", "..", "X", "12.5", "-3"]
    df = sidra(spark, [(str(i), "93", "2022", None, v) for i, v in enumerate(valores)])
    obtido = [linha.valor for linha in df.orderBy("cod_municipio").collect()]
    assert obtido == [0.0, None, None, None, 12.5, -3.0]


def test_esgoto_soma_rede_e_fossa_septica(spark):
    df = sidra(spark, [("1", "381", "2022", "46292", "200"), ("1", "381", "2022", "46290", "100"),
                       ("1", "381", "2022", "72112", "50")])
    assert t.cobertura_esgoto(df).first().esgoto == 75


def test_setor_usa_ultimo_ano_disponivel(spark):
    df = sidra(spark, [("1", "513", "2021", None, "9"), ("1", "517", "2021", None, "5"),
                       ("1", "517", "2020", None, "99"), ("1", "513", "2022", None, "...")])
    linha = t.setor_dominante(df).first()
    assert (linha.setor, linha.ano_setor) == ("Agropecuária", 2021)


def test_concentracao_do_pib(spark):
    df = sidra(spark, [(str(i), "37", "2022", None, v) for i, v in enumerate(["40", "20", "20", "20"])])
    linha = t.concentracao_pib(df).first()
    assert linha.municipios_metade_pib == 2
    assert [m.cod_municipio for m in linha.lista] == ["0", "1"]


def test_concentracao_para_exatamente_na_metade(spark):
    df = sidra(spark, [(str(i), "37", "2022", None, v) for i, v in enumerate(["50", "30", "20"])])
    assert t.concentracao_pib(df).first().municipios_metade_pib == 1


def test_validacao_barra_dado_incompleto(spark):
    colunas = ", ".join(f"cast(null as double) as {c}" for c in t.INDICADORES)
    with pytest.raises(ValueError, match="nulos"):
        t.validar(spark.sql(f"select '1' as cod_municipio, {colunas}"), minimo_municipios=1)
