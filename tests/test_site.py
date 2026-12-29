"""Testes do site no navegador. Rodam depois do pipeline, com os dados gerados."""
import functools
import http.server
import os
import threading
from pathlib import Path

import pytest

SITE = Path(os.environ.get("SITE_DIR", Path(__file__).parent.parent / "docs"))
pytestmark = pytest.mark.skipif(
    not (SITE / "dados" / "municipios.json").exists(), reason="rode python -m pipeline antes")

MEDIR_SALTOS = """
window.saltos = 0;
new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) saltos += e.value; }))
  .observe({type: 'layout-shift', buffered: true});
"""


class _Silencioso(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@pytest.fixture(scope="module")
def endereco():
    servidor = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), functools.partial(_Silencioso, directory=str(SITE)))
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{servidor.server_port}/"
    servidor.shutdown()


@pytest.fixture(scope="module")
def navegador():
    sync_api = pytest.importorskip("playwright.sync_api")
    with sync_api.sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"))
        yield b
        b.close()


@pytest.fixture
def abrir(navegador, endereco):
    contextos = []

    def _abrir(caminho="", largura=1440, altura=900, preparar=None, esperar=True):
        contexto = navegador.new_context(viewport={"width": largura, "height": altura})
        contextos.append(contexto)
        pagina = contexto.new_page()
        pagina.erros = []
        pagina.on("pageerror", lambda e: pagina.erros.append(str(e)))
        pagina.add_init_script(MEDIR_SALTOS)
        if preparar:
            preparar(pagina)
        pagina.goto(endereco + caminho)
        if esperar:
            pagina.wait_for_selector("html:not(.carregando)", state="attached")
        return pagina

    yield _abrir
    for c in contextos:
        c.close()


def test_abre_sem_erros_e_com_todas_as_secoes(abrir):
    p = abrir()
    assert p.erros == []
    titulos = p.locator("section h2").all_inner_texts()
    assert len(titulos) >= 8 and all(t.strip() for t in titulos)


def test_mostra_carregamento_enquanto_os_dados_nao_chegam(abrir):
    p = abrir(esperar=False, preparar=lambda p: p.route("**/malha.json", lambda r: None))
    assert p.locator("#carregando").is_visible()
    assert p.locator(".faixa").count() == 6  # a estrutura já está no lugar


def test_mapa_pronto_esconde_o_aviso_e_aceita_clique(abrir):
    p = abrir(largura=1440)
    p.wait_for_timeout(1500)
    assert not p.locator("#carregando").is_visible()
    antes = p.locator("#cidade").inner_text()
    caixa = p.locator("#mapa").bounding_box()
    p.mouse.click(caixa["x"] + caixa["width"] * 0.45, caixa["y"] + caixa["height"] * 0.45)
    assert p.locator("#cidade").inner_text() != antes


def test_falha_de_rede_permite_tentar_de_novo(abrir):
    bloqueio = "**/municipios.json"
    p = abrir(esperar=False, preparar=lambda p: p.route(bloqueio, lambda r: r.abort()))
    p.get_by_role("button", name="Tentar de novo").wait_for()
    p.unroute(bloqueio)
    p.get_by_role("button", name="Tentar de novo").click()
    p.wait_for_selector("html:not(.carregando)", state="attached")
    assert p.locator("#cidade").inner_text() == "Brasília, DF"


@pytest.mark.parametrize("largura", [360, 390, 768, 1024, 1440])
def test_nao_salta_nem_rola_para_o_lado(abrir, largura):
    p = abrir(largura=largura, altura=844)
    p.wait_for_timeout(1500)
    assert p.evaluate("saltos") < 0.1
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")


def test_busca_pelo_teclado(abrir):
    p = abrir()
    p.get_by_label("Buscar cidade").fill("goiania")
    p.keyboard.press("Enter")
    assert p.locator("#cidade").inner_text() == "Goiânia, GO"
    p.wait_for_url("**/*m=5208707*")


def test_tabela_funciona_pelo_teclado(abrir):
    p = abrir()
    botao = p.locator("#corpo tr").nth(3).get_by_role("button")
    cidade = botao.inner_text()
    botao.focus()
    p.keyboard.press("Enter")
    assert p.locator("#cidade").inner_text() == cidade
    # redesenhar a tabela não pode jogar o foco para o começo da página
    assert p.evaluate("document.activeElement.textContent") == cidade


def test_link_guarda_cidade_indicador_e_ano(abrir):
    p = abrir("?m=3304557&i=esgoto&a=2010")
    assert p.locator("#cidade").inner_text() == "Rio de Janeiro, RJ"
    assert p.locator(".faixa[aria-checked=true]").get_attribute("data-k") == "esgoto"
    assert p.locator("#ano").input_value() == "2010"
    p.locator("#ano").fill("2015")
    p.locator(".faixa[data-k=crescimento]").click()
    p.wait_for_url("**/*i=crescimento&a=2015*")


def test_link_com_valores_invalidos_abre_no_padrao(abrir):
    p = abrir("?m=abc&i=nada&a=1800")
    assert p.erros == []
    assert p.locator("#cidade").inner_text() == "Brasília, DF"


@pytest.mark.parametrize("largura", [390, 1440])
def test_acessibilidade(abrir, largura):
    axe = pytest.importorskip("axe_playwright_python.sync_playwright").Axe()
    p = abrir(largura=largura)
    p.wait_for_timeout(1500)
    violacoes = axe.run(p, options={"runOnly": ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]}).response["violations"]
    assert [(v["id"], v["nodes"][0]["target"]) for v in violacoes] == []
