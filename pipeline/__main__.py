"""Uso: python -m pipeline [--forcar] [--sem-download]"""
import argparse
import logging

from . import extrair, publicar, transformar


def main() -> None:
    parser = argparse.ArgumentParser(description="Raio-X dos Municípios")
    parser.add_argument("--forcar", action="store_true", help="baixa tudo de novo")
    parser.add_argument("--sem-download", action="store_true", help="usa só o que já está em data/bronze")
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    if not args.sem_download:
        extrair.executar(forcar=args.forcar)

    spark = transformar.criar_spark()
    spark.sparkContext.setLogLevel("ERROR")
    try:
        ouro = transformar.executar(spark)
        publicar.executar(ouro)
        logging.info("Pronto: %d municípios publicados em docs/dados", ouro["brasil"]["municipios"])
    finally:
        spark.stop()


if __name__ == "__main__":
    main()
