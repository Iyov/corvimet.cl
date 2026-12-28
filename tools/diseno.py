"""Etapa 3: diseño nuevo, pensado primero para el celular.

Genera páginas HTML propias (sin jQuery ni Elementor) a partir de config/catalogo.json,
con un solo CSS y un solo JS externos (config/diseno/). Diseño aprobado por el cliente
(2026-12-13): PREFIJO = "" y estas páginas reemplazan a las de la copia de WordPress en las
mismas URL, con su propio SEO (canonical, Open Graph, JSON-LD) y el sitemap.xml.
Con VISTA_PREVIA = True vuelve a publicarse bajo PREFIJO con noindex y la banda de aviso.

harden.py lo llama al final (después de convertir las imágenes a WebP).
Uso directo: python tools/diseno.py  (requiere public/ ya generado)
"""
import hashlib, json, os, re, shutil, unicodedata
from html import escape
from urllib.parse import quote

from PIL import Image

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(REPO, "public")
CONFIG = os.path.join(REPO, "config")
PREFIJO = ""  # "/nuevo" para una vista previa
VISTA_PREVIA = False  # banda de aviso, noindex y textos [Por confirmar…]
# Páginas de WordPress que el diseño nuevo no reemplaza (301 en config/_redirects)
SIN_REEMPLAZO = (os.path.join("tienda", "page"),)
# Páginas de la tienda (etapa 5): se publican sin indexar y fuera del sitemap
SIN_INDEXAR = ("carrito", os.path.join("pedido", "resultado"))
DOMINIO = "https://corvimet.cl"

with open(os.path.join(CONFIG, "catalogo.json"), encoding="utf-8") as _f:
    CATALOGO = json.load(_f)
with open(os.path.join(CONFIG, "contenido.json"), encoding="utf-8") as _f:
    CONTENIDO = json.load(_f)
with open(os.path.join(CONFIG, "seo.json"), encoding="utf-8") as _f:
    SEO = json.load(_f)

CATEGORIAS = {c["slug"]: c for c in CATALOGO["categorias"]}
PRODUCTOS = CATALOGO["productos"]
WHATSAPP = CONTENIDO["cotizar"]["whatsapp"]
WA_VISIBLE = "+56 9 4105 8461"
CORREO = "corvimet.trompos@gmail.com"
TELEFONOS = [("+56941058461", "+56 9 4105 8461"), ("+56937758648", "+56 9 3775 8648"),
             ("+56985240116", "+56 9 8524 0116")]
DIRECCION = "Camino Los Talaveras 46, Maipú, Región Metropolitana"
MAPA = "https://www.google.com/maps/search/?api=1&query=" + quote("Camino Los Talaveras 46, Maipú, Chile")
MOTORES = {"electrico": "Eléctrico", "bencinero": "Bencinero"}
LOGO = "/wp-content/uploads/2021/06/LOGO-CORVIMET-NUEVO"
FOTO_PORTADA = "/wp-content/uploads/2026/03/WhatsApp-Image-2026-03-19-at-20.44.01"

stats = {"paginas": 0}
URLS = []  # rutas publicadas, en orden, para sitemap.xml
ACTUAL = ' aria-current="page"'


# ---------------------------------------------------------------- utilidades

def u(ruta: str) -> str:
    """Ruta interna con el prefijo de la vista previa."""
    return PREFIJO + ruta


def precio(n: int) -> str:
    return "$" + f"{n:,}".replace(",", ".")


def normalizar(t: str) -> str:
    t = unicodedata.normalize("NFD", t.lower())
    return "".join(c for c in t if unicodedata.category(c) != "Mn")


def icono(nombre: str) -> str:
    return ICONOS[nombre]


ICONOS = {
    "whatsapp": '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.2-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z"/></svg>',
    "telefono": '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2Z"/></svg>',
    "buscar": '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Zm5.3-2.2L21 21"/></svg>',
    "carrito": '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm10 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM1 2v2h2l3.6 7.6-1.4 2.4C4.5 15.4 5.5 17 7 17h12v-2H7.4l1.1-2h7.5c.7 0 1.4-.4 1.7-1l3.6-6.5A1 1 0 0 0 20.4 4H5.2l-.9-2H1Z"/></svg>',
    "menu": '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16"/></svg>',
    "taller": '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M2 21V9l6 3V9l6 3V4h3l1 6h4v11H2Zm4-4h2v-2H6v2Zm5 0h2v-2h-2v2Zm5 0h2v-2h-2v2Z"/></svg>',
    "reloj": '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 10.4 3.6 2.1-1 1.7L11 13.5V6h2v6.4Z"/></svg>',
    "camion": '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 8h-3V4H3a2 2 0 0 0-2 2v11h2a3 3 0 0 0 6 0h6a3 3 0 0 0 6 0h2v-5l-3-4ZM6 18.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm13.5-9 2 2.5H17V9.5h2.5ZM18 18.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z"/></svg>',
    "escudo": '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3Zm-1.2 14.2L7 12.4l1.4-1.4 2.4 2.4 4.8-4.8L17 10l-6.2 6.2Z"/></svg>',
    "flecha": '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M5 12h14m-6-6 6 6-6 6"/></svg>',
    "mapa": '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7Zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5Z"/></svg>',
}


# ---------------------------------------------------------------- imágenes

_cache_img = {}


def variantes(base: str):
    """Tamaños .webp publicados de una imagen de WordPress: [(url, ancho, alto)] de menor a mayor,
    solo los que conservan la proporción del original (los recortes cuadrados de WooCommerce no)."""
    if base in _cache_img:
        return _cache_img[base]
    carpeta, nombre = os.path.split(base)
    disco = os.path.join(OUT, carpeta.lstrip("/"))
    with Image.open(os.path.join(disco, nombre + ".webp")) as im:
        W, H = im.size
    tallo = nombre[:-len("-scaled")] if nombre.endswith("-scaled") else nombre
    patron = re.compile(r"^" + re.escape(tallo) + r"-(\d+)x(\d+)\.webp$")
    por_ancho = {W: (f"{base}.webp", W, H, 0.0)}
    for fn in os.listdir(disco):
        m = patron.match(fn)
        if m:
            w, h = int(m.group(1)), int(m.group(2))
            # Los tamaños de WordPress redondean el alto: tolerar 1 px de diferencia
            dif = abs(h - w * H / W)
            if w < W and dif <= 1.5 and (w not in por_ancho or dif < por_ancho[w][3]):
                por_ancho[w] = (f"{carpeta}/{fn}", w, h, dif)
    lista = sorted((v[:3] for v in por_ancho.values()), key=lambda x: x[1])
    _cache_img[base] = lista
    return lista


def img(base: str, alt: str, sizes: str, clase: str = "", max_ancho: int = 1600, prioridad: bool = False) -> str:
    vs = [v for v in variantes(base) if v[1] <= max_ancho] or variantes(base)[:1]
    src, w, h = next((v for v in vs if v[1] >= 600), vs[-1])
    srcset = ", ".join(f"{url} {ancho}w" for url, ancho, _ in vs)
    carga = 'fetchpriority="high"' if prioridad else 'loading="lazy"'
    cls = f' class="{clase}"' if clase else ""
    return (f'<img{cls} src="{src}" srcset="{srcset}" sizes="{sizes}" width="{w}" height="{h}" '
            f'alt="{escape(alt)}" {carga} decoding="async">')


# ---------------------------------------------------------------- piezas comunes

NAV = [("/tienda/", "Tienda"), ("/categoria-producto/betoneras/", "Betoneras"),
       ("/categoria-producto/hormigon/", "Hormigón"), ("/categoria-producto/placas/", "Placas"),
       ("/#nosotros", "Nosotros"), ("/#contacto", "Contacto")]


def wa(texto: str) -> str:
    return f"https://wa.me/{WHATSAPP}?text={quote(texto)}"


def cabecera(actual: str) -> str:
    def enlaces():
        return "".join(f'<a href="{u(r)}"{ACTUAL if r == actual else ""}>{t}</a>' for r, t in NAV)
    aviso = ""
    if VISTA_PREVIA:
        aviso = ('<div class="aviso-previa">Vista previa del <strong>diseño nuevo</strong>. '
                 '<a href="/">Ver el sitio actual</a></div>')
    return f"""{aviso}<header class="cab">
<div class="cab-in">
<a class="logo" href="{u('/')}" aria-label="Corvimet, inicio"><img src="{LOGO}-300x80.webp" srcset="{LOGO}-300x80.webp 300w, {LOGO}-600x160.webp 600w" sizes="180px" width="300" height="80" alt="Corvimet"></a>
<nav class="nav-escritorio" aria-label="Principal">{enlaces()}</nav>
<a class="cab-buscar" href="{u('/tienda/')}#buscar" aria-label="Buscar productos">{icono("buscar")}</a>
<a class="cab-carrito" href="{u('/carrito/')}" aria-label="Carrito">{icono("carrito")}<span data-carrito-n hidden></span></a>
<details class="menu-movil"><summary aria-label="Abrir menú">{icono("menu")}<span>Menú</span></summary>
<nav aria-label="Principal (móvil)">{enlaces()}<a class="menu-wa" href="{wa("Hola, quiero hacer una consulta.")}" target="_blank" rel="noopener noreferrer">{icono("whatsapp")} Escríbenos por WhatsApp</a></nav>
</details>
</div>
</header>"""


def pie(barra: str = "") -> str:
    tels = "".join(f'<li><a href="tel:{n}">Teléfono {v}</a></li>' for n, v in TELEFONOS[1:])
    return f"""<footer class="pie">
<div class="pie-in">
<div><img class="pie-logo" src="{LOGO}-300x80.webp" width="300" height="80" alt="Corvimet" loading="lazy">
<p>Fabricamos betoneras, hormigoneras y equipos para hormigón en Maipú, con despacho a todo Chile.</p></div>
<div><h2>Contacto</h2><ul>
<li><a href="{wa("Hola, quiero hacer una consulta.")}" target="_blank" rel="noopener noreferrer">WhatsApp y teléfono {WA_VISIBLE}</a></li>
{tels}<li><a href="mailto:{CORREO}">{CORREO}</a></li></ul></div>
<div><h2>Horario</h2><ul><li>Lunes a jueves: 8:30 a 17:00</li><li>Viernes: 8:30 a 15:00</li><li>Sábado y domingo: cerrado</li></ul>
<p><a href="{MAPA}" target="_blank" rel="noopener noreferrer">{DIRECCION}</a></p></div>
<div><h2>Tienda</h2><ul>
<li><a href="{u('/tienda/')}">Todos los productos</a></li>
{"".join(f'<li><a href="{u("/categoria-producto/" + c["slug"] + "/")}">{escape(c["nombre"])}</a></li>' for c in CATALOGO["categorias"])}
<li><a href="{u('/politica-de-entrega/')}">Política de entrega</a></li></ul></div>
</div>
<p class="pie-legal">© Corvimet. Precios en pesos chilenos.</p>
</footer>
<div class="barra-movil">
{barra or f'<a class="btn btn-wa" href="{wa("Hola, quiero hacer una consulta.")}" target="_blank" rel="noopener noreferrer">{icono("whatsapp")} WhatsApp</a>'}
<a class="btn btn-borde" href="tel:{TELEFONOS[0][0]}">{icono("telefono")} Llamar</a>
</div>"""


def absoluta(ruta: str) -> str:
    return DOMINIO + ruta


def imagen_grande(base: str) -> str:
    """URL absoluta de la versión más grande publicada de una foto (Open Graph y JSON-LD)."""
    return absoluta(variantes(base)[-1][0])


def ld_migas(items) -> dict:
    """BreadcrumbList con URL absolutas; items: [(ruta, nombre)], el último es la página actual."""
    return {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i, "name": nombre, "item": absoluta(ruta)}
        for i, (ruta, nombre) in enumerate(items, 1)]}


def cabecera_seo(ruta: str, titulo: str, descripcion: str, ld, og_tipo: str, imagen: str | None) -> str:
    """Canonical, Open Graph y JSON-LD con el dominio final (antes los ponía seo_pass en el HTML de WordPress)."""
    if VISTA_PREVIA:
        return ""
    og = [("og:locale", "es_CL"), ("og:site_name", "Corvimet"), ("og:type", og_tipo), ("og:title", titulo),
          ("og:description", descripcion), ("og:url", absoluta(ruta)),
          ("og:image", imagen or absoluta(SEO["imagen"]))]
    partes = [f'<link rel="canonical" href="{absoluta(ruta)}">']
    partes += [f'<meta property="{k}" content="{escape(v)}">' for k, v in og]
    partes.append('<meta name="twitter:card" content="summary_large_image">')
    if ld:
        datos = json.dumps({"@context": "https://schema.org", "@graph": list(ld)}, ensure_ascii=False)
        datos = datos.replace("</", "<\\/")
        partes.append(f'<script type="application/ld+json">{datos}</script>')
    return "\n".join(partes) + "\n"


def por_confirmar(html: str) -> str:
    """Lo que falta confirmar con el cliente solo se muestra en la vista previa; nunca se publica."""
    return html if VISTA_PREVIA else ""


def pagina(ruta: str, titulo: str, descripcion: str, cuerpo: str, scripts=(), barra: str = "",
           ld=(), og_tipo: str = "website", imagen: str | None = None, archivo: str | None = None,
           plantilla: bool = False) -> None:
    """archivo: ruta fija dentro de public/ (404.html), sin SEO, indexación ni sitemap.
    plantilla: archivo con SEO completo para el Worker (_plantillas/producto.tpl), fuera del sitemap."""
    sin_seo = bool(archivo) and not plantilla
    robots = "noindex, nofollow" if VISTA_PREVIA or sin_seo else "max-image-preview:large"
    js = "".join(f'<script src="{s}" defer></script>' for s in (RECURSOS["corvimet.js"], *scripts))
    seo = "" if sin_seo else cabecera_seo(ruta, titulo, descripcion, ld, og_tipo, imagen)
    html = f"""<!DOCTYPE html>
<html lang="es-CL">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(titulo)}</title>
<meta name="description" content="{escape(descripcion)}">
<meta name="robots" content="{robots}">
<meta name="theme-color" content="#111111">
<link rel="icon" href="/favicon.ico">
<link rel="stylesheet" href="{RECURSOS["corvimet.css"]}">
{seo}{js}
</head>
<body>
<a class="saltar" href="#contenido">Saltar al contenido</a>
{cabecera(ruta)}
<main id="contenido">
{cuerpo}
</main>
{pie(barra)}
</body>
</html>
"""
    destino = os.path.join(OUT, archivo) if archivo else os.path.join(OUT, u(ruta).strip("/").replace("/", os.sep), "index.html")
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    with open(destino, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    stats["paginas"] += 1
    if not archivo:
        URLS.append(ruta)


def texto_busqueda(p: dict) -> str:
    partes = [p["nombre"], p["tipo"], CATEGORIAS[p["categoria"]]["corto"]]
    if p["capacidad"]:
        partes += [f'{p["capacidad"]}l', f'{p["capacidad"]} litros']
    if p["motor"] == "electrico":
        partes += ["electrico electrica"]
    elif p["motor"] == "bencinero":
        partes += ["bencinero bencinera bencina"]
    return normalizar(" ".join(partes))


# Tarjeta de producto. La misma plantilla sirve al HTML estático y al Worker (_plantillas/tarjeta.tpl,
# src/plantillas.ts), que la llena con los datos de D1: así un producto nuevo o renombrado se ve igual.
TARJETA = """<li class="tarjeta" data-slug="{slug}" data-cat="{cat}" data-motor="{motor}" data-cap="{cap}" data-texto="{texto}">
<a href="{href}">
<div class="tarjeta-img">{foto_html}</div>
<p class="tarjeta-tipo">{cat_corto}</p>
<h3>{nombre}</h3>
{detalle_html}
<p class="tarjeta-precio"><span class="precio-valor" data-precio="{slug}">{precio_html}</span>{etiquetas_html}</p>
</a>
</li>"""
SIZES_TARJETA = "(min-width: 1100px) 260px, (min-width: 700px) 30vw, 46vw"
SIZES_FICHA = "(min-width: 900px) 560px, 100vw"


def tarjeta(p: dict, prioridad: bool = False) -> str:
    detalles = []
    if p["capacidad"]:
        detalles.append(f'{p["capacidad"]} litros')
    if p["motor"]:
        detalles.append(MOTORES[p["motor"]])
    det = f'<p class="tarjeta-det">{" · ".join(detalles)}</p>' if detalles else ""
    return TARJETA.format(
        slug=p["slug"], cat=p["categoria"], motor=p["motor"] or "", cap=p["capacidad"] or "",
        texto=escape(texto_busqueda(p)), href=u("/producto/" + p["slug"] + "/"),
        foto_html=img(p["imagen"], p["nombre"], SIZES_TARJETA, max_ancho=768, prioridad=prioridad),
        cat_corto=escape(CATEGORIAS[p["categoria"]]["corto"]), nombre=escape(p["nombre"]), detalle_html=det,
        precio_html=precio(p["precio"]), etiquetas_html="")


def plantilla_tarjeta() -> str:
    """Tarjeta con marcas {{campo}} (texto) y {{campo_html}} (HTML ya armado) para el Worker."""
    campos = ("slug", "cat", "motor", "cap", "texto", "href", "foto_html", "cat_corto", "nombre", "detalle_html",
              "precio_html", "etiquetas_html")
    return TARJETA.format(**{c: "{{" + c + "}}" for c in campos})


def migas(items) -> str:
    li = "".join(f'<li><a href="{u(r)}">{escape(t)}</a></li>' if r else f'<li aria-current="page">{escape(t)}</li>'
                 for r, t in items)
    return f'<nav class="migas" aria-label="Migas de pan"><ol>{li}</ol></nav>'


# ---------------------------------------------------------------- páginas

def foto_portada() -> str:
    """Vertical en el escritorio y recorte apaisado en el celular (dirección de arte con <picture>)."""
    vert = [v for v in variantes(FOTO_PORTADA) if v[1] <= 768]
    srcset_v = ", ".join(f"{u_} {w}w" for u_, w, _ in vert)
    srcset_m = ", ".join(f"{u_} {w}w" for u_, w, _ in PORTADA_MOVIL)
    src, w, h = PORTADA_MOVIL[1] if len(PORTADA_MOVIL) > 1 else PORTADA_MOVIL[0]
    return (f'<picture><source media="(min-width: 900px)" srcset="{srcset_v}" sizes="420px">'
            f'<img src="{src}" srcset="{srcset_m}" sizes="100vw" width="{w}" height="{h}" '
            f'alt="Hormigonera Corvimet en una obra" fetchpriority="high" decoding="async"></picture>')


def cuantos(cat: str) -> str:
    n = sum(1 for p in PRODUCTOS if p["categoria"] == cat)
    return "1 producto" if n == 1 else f"{n} productos"


def portada():
    cats = "".join(f"""<li><a class="cat" href="{u('/categoria-producto/' + c['slug'] + '/')}">
<div class="cat-img">{img(c['imagen'], c['nombre'], "(min-width: 900px) 360px, 90vw", max_ancho=768)}</div>
<div class="cat-txt"><h3>{escape(c['nombre'])}</h3><p>{escape(c['resumen'])}</p>
<span class="cat-n"><span data-cuantos="{c['slug']}">{cuantos(c['slug'])}</span> {icono("flecha")}</span></div></a></li>"""
                   for c in CATALOGO["categorias"])
    destacados = "".join(tarjeta(p) for p in PRODUCTOS if p["destacado"])
    contacto = formulario_contacto()
    cuerpo = f"""<section class="heroe">
<div class="heroe-in">
<div class="heroe-txt">
<p class="antetitulo">Fabricación propia en Maipú</p>
<h1>Betoneras, hormigoneras y equipos para hormigón</h1>
<p class="heroe-sub">Fabricamos cada equipo a pedido en 3 a 5 días hábiles y despachamos a todo Chile.</p>
<div class="heroe-acciones">
<a class="btn btn-negro" href="{u('/tienda/')}">Ver productos {icono("flecha")}</a>
<a class="btn btn-wa" href="{wa("Hola, quiero cotizar un equipo.")}" target="_blank" rel="noopener noreferrer">{icono("whatsapp")} Cotizar por WhatsApp</a>
</div>
<form class="buscador" action="{u('/tienda/')}" method="get" role="search">
<label for="b-portada" class="oculto">Buscar productos</label>
<input id="b-portada" name="q" type="search" placeholder="Busca: 400L, bencinera, molde…" autocomplete="off">
<button type="submit" aria-label="Buscar">{icono("buscar")}</button>
</form>
</div>
<div class="heroe-foto">{foto_portada()}</div>
</div>
</section>

<section class="seccion">
<div class="contenedor">
<h2 class="titulo">Nuestras categorías</h2>
<ul class="cats">{cats}</ul>
</div>
</section>

<section class="seccion confianza" aria-labelledby="t-confianza">
<div class="contenedor">
<h2 class="titulo" id="t-confianza">Por qué comprar en Corvimet</h2>
<ul class="razones">
<li>{icono("taller")}<h3>Fabricación propia</h3><p>Diseñamos y fabricamos en nuestro taller de Maipú. Hablas directo con quien hace tu equipo.</p></li>
<li>{icono("reloj")}<h3>Listo en 3 a 5 días hábiles</h3><p>Fabricamos a pedido una vez concretada la compra.</p></li>
<li>{icono("camion")}<h3>Despacho a todo Chile</h3><p>En Santiago entregamos en 1 día hábil; a regiones, por transportista. <a href="{u('/politica-de-entrega/')}">Ver política de entrega</a></p></li>
{por_confirmar(f'<li class="por-confirmar">{icono("escudo")}<h3>Garantía</h3><p>[Por confirmar con Corvimet: plazo y cobertura de la garantía.]</p></li>')}
</ul>
{por_confirmar('<div class="obras por-confirmar"><h3>Obras y clientes</h3><p>[Espacio para fotos de equipos trabajando en obras y nombres o comentarios de clientes, cuando Corvimet los envíe.]</p></div>')}
</div>
</section>

<section class="seccion">
<div class="contenedor">
<div class="titulo-fila"><h2 class="titulo">Productos destacados</h2><a href="{u('/tienda/')}">Ver todos {icono("flecha")}</a></div>
<ul class="grilla" data-lista="destacados">{destacados}</ul>
</div>
</section>

<section class="seccion nosotros" id="nosotros">
<div class="contenedor angosto">
<h2 class="titulo">Un poco de nosotros</h2>
<p>En Corvimet buscamos la mejora continua, de manera sistemática y permanente, con los más altos estándares de calidad y optimizando el uso de los recursos.</p>
<p>Queremos dejar un sello de cordialidad y cercanía con nuestros clientes, para que su experiencia de compra sea la más satisfactoria, con el compromiso de entregar el mejor producto del mercado.</p>
</div>
</section>

<section class="seccion contacto" id="contacto">
<div class="contenedor contacto-in">
<div>
<h2 class="titulo">Contacto</h2>
<p>Escríbenos y te respondemos a la brevedad. Si prefieres, cotiza directo por WhatsApp.</p>
{contacto}
</div>
<div class="donde">
<h3>Dónde estamos</h3>
<p>{DIRECCION}</p>
<p><a class="btn btn-borde" href="{MAPA}" target="_blank" rel="noopener noreferrer">{icono("mapa")} Cómo llegar</a></p>
<h3>Horario de atención</h3>
<dl class="horario"><dt>Lunes a jueves</dt><dd>8:30 a 17:00</dd><dt>Viernes</dt><dd>8:30 a 15:00</dd><dt>Sábado y domingo</dt><dd>Cerrado</dd></dl>
<h3>Teléfonos</h3>
<ul class="lista-simple">{"".join(f'<li><a href="tel:{n}">{v}</a></li>' for n, v in TELEFONOS)}<li><a href="mailto:{CORREO}">{CORREO}</a></li></ul>
</div>
</div>
</section>"""
    negocio = dict(SEO["negocio"], **{"@id": absoluta("/") + "#negocio", "url": absoluta("/"),
                                      "logo": absoluta(SEO["imagen"]), "image": absoluta(SEO["imagen"]),
                                      "priceRange": f"{precio(min(x['precio'] for x in PRODUCTOS))} - "
                                                    f"{precio(max(x['precio'] for x in PRODUCTOS))}"})
    sitio = {"@type": "WebSite", "@id": absoluta("/") + "#sitio", "url": absoluta("/"), "name": "Corvimet",
             "inLanguage": "es-CL", "publisher": {"@id": negocio["@id"]}}
    pagina("/", "Corvimet | Betoneras, hormigoneras y equipos para hormigón",
           SEO["paginas"]["/"]["descripcion"], cuerpo, ("/assets/corvimet-contacto.js",), ld=(negocio, sitio))


def formulario_contacto() -> str:
    sitekey = CONTENIDO["contacto"]["sitekey"]
    return f"""<form class="form" id="corvimet-contacto" method="post" action="/api/contact" data-sitekey="{sitekey}">
<div class="form-fila">
<p><label for="cf-nombre">Nombre</label><input id="cf-nombre" name="nombre" type="text" autocomplete="name" minlength="2" maxlength="100" required></p>
<p><label for="cf-telefono">Teléfono <span class="opcional">(opcional)</span></label><input id="cf-telefono" name="telefono" type="tel" autocomplete="tel" maxlength="30"></p>
</div>
<p><label for="cf-email">Correo</label><input id="cf-email" name="email" type="email" autocomplete="email" maxlength="254" required></p>
<p><label for="cf-mensaje">Mensaje</label><textarea id="cf-mensaje" name="mensaje" rows="4" minlength="5" maxlength="3000" required></textarea></p>
<div class="trampa" aria-hidden="true"><label for="cf-sitio-web">No completar</label><input id="cf-sitio-web" name="sitio_web" type="text" tabindex="-1" autocomplete="off"></div>
<div class="turnstile" id="corvimet-turnstile"></div>
<button class="btn btn-negro" type="submit">Enviar mensaje</button>
<div class="corvimet-estado" id="corvimet-estado" role="status" aria-live="polite"></div>
<noscript><p class="corvimet-estado">Para enviar el formulario necesitas JavaScript. También puedes escribirnos por WhatsApp al <a href="https://wa.me/{WHATSAPP}">{WA_VISIBLE}</a> o a <a href="mailto:{CORREO}">{CORREO}</a>.</p></noscript>
</form>"""


def filtros(cat_actual: str | None) -> str:
    """Filtros de la tienda. Sin JS se ven solo los enlaces a las categorías."""
    def chip(grupo, valor, texto):
        return f'<button type="button" class="chip" data-grupo="{grupo}" data-valor="{valor}" aria-pressed="false">{texto}</button>'

    caps = sorted({p["capacidad"] for p in PRODUCTOS if p["capacidad"]})
    enlaces_cat = "".join(
        f'<a class="chip" href="{u("/categoria-producto/" + c["slug"] + "/")}"'
        f'{ACTUAL if c["slug"] == cat_actual else ""}>{escape(c["corto"])}</a>'
        for c in CATALOGO["categorias"])
    todas = f'<a class="chip" href="{u("/tienda/")}"{"" if cat_actual else ACTUAL}>Todas</a>'
    return f"""<div class="filtros">
<div class="buscador buscador-tienda" role="search" data-solo-js hidden>
<label for="buscar" class="oculto">Buscar productos</label>
<input id="buscar" name="q" type="search" placeholder="Busca: 400L, bencinera, molde…" autocomplete="off">
<span class="buscador-ico">{icono("buscar")}</span>
</div>
<div class="grupo"><span class="grupo-t">Categoría</span><div class="chips">{todas}{enlaces_cat}</div></div>
<div class="grupo" data-solo-js hidden><span class="grupo-t">Motor</span><div class="chips">{chip("motor", "electrico", "Eléctrico")}{chip("motor", "bencinero", "Bencinero")}</div></div>
<div class="grupo" data-solo-js hidden><span class="grupo-t">Capacidad</span><div class="chips">{"".join(chip("cap", str(c), f"{c} L") for c in caps)}</div></div>
<p class="resultado" data-solo-js hidden><span id="conteo" aria-live="polite"></span> <button type="button" class="limpiar" id="limpiar" hidden>Quitar filtros</button></p>
</div>"""


def listado(ruta: str, titulo_h1: str, intro: str, productos, cat_actual: str | None, titulo: str, desc: str):
    tarjetas = "".join(tarjeta(p, prioridad=i < 2) for i, p in enumerate(productos))
    if cat_actual:
        items = [("/", "Inicio"), ("/tienda/", "Tienda"), (None, CATEGORIAS[cat_actual]["corto"])]
    else:
        items = [("/", "Inicio"), (None, "Tienda")]
    cuerpo = f"""<div class="contenedor">
{migas(items)}
<h1 class="titulo-pagina">{escape(titulo_h1)}</h1>
<p class="intro">{escape(intro)}</p>
{filtros(cat_actual)}
<ul class="grilla" id="productos" data-lista="{cat_actual or 'todos'}">{tarjetas}</ul>
<div class="vacio" id="vacio" hidden><p>No encontramos productos con esos filtros.</p>
<p><a class="btn btn-wa" href="{wa("Hola, busco un equipo que no encontré en la tienda.")}" target="_blank" rel="noopener noreferrer">{icono("whatsapp")} Pregúntanos por WhatsApp</a></p></div>
</div>"""
    ld = [("/", "Inicio")] + [(r, t) for r, t in items if r and r != "/"] + [(ruta, items[-1][1])]
    pagina(ruta, titulo, desc, cuerpo, ld=(ld_migas(ld),))


def tienda():
    listado("/tienda/", "Tienda", "Betoneras, hormigoneras, moldes y equipos para hormigón fabricados en Maipú.",
            PRODUCTOS, None, "Tienda: betoneras, hormigoneras y equipos | Corvimet",
            SEO["paginas"]["/tienda/"]["descripcion"])
    for c in CATALOGO["categorias"]:
        ruta = f"/categoria-producto/{c['slug']}/"
        cfg = SEO["paginas"].get(ruta, {})
        listado(ruta, c["nombre"], c["resumen"], [p for p in PRODUCTOS if p["categoria"] == c["slug"]],
                c["slug"], f"{c['nombre']} | Corvimet", cfg.get("descripcion", c["resumen"]))


def ficha(p: dict, plantilla_worker: bool = False):
    """plantilla_worker: escribe _plantillas/producto.tpl con marcas {{campo}} en vez de un producto."""
    if plantilla_worker:
        cat = {"slug": "{{cat_slug}}", "corto": "{{cat_corto}}", "nombre": "{{cat_nombre}}"}
        precio_txt, precio_num = "{{precio}}", "{{precio_num}}"
        precio_vis, etiquetas = "{{precio_html}}", "{{etiquetas_html}}"
        agotado = "{{agotado}}"
    else:
        cat = CATEGORIAS[p["categoria"]]
        precio_txt, precio_num = precio(p["precio"]), p["precio"]
        precio_vis, etiquetas = precio_txt, ""
        agotado = "0"
    url_final = f"{DOMINIO}/producto/{p['slug']}/"
    plantilla = CONTENIDO["cotizar"]["mensaje"].format(
        producto=p["nombre"], precio=precio_txt, cantidad="{cantidad}", url=url_final)
    mensaje = quote(plantilla).replace("%7Bcantidad%7D", "{cantidad}")
    base_wa = f"https://wa.me/{WHATSAPP}?text="
    def enlace_cotizar(clase: str, texto: str) -> str:
        return (f'<a class="{clase}" href="{base_wa}{mensaje.replace("{cantidad}", "1")}" data-wa="{base_wa}" '
                f'data-mensaje="{escape(mensaje)}" target="_blank" rel="noopener noreferrer">{icono("whatsapp")} {texto}</a>')

    filas = [("Tipo", p["tipo"]), ("Categoría", cat["nombre"])]
    if p["capacidad"]:
        filas.append(("Capacidad", f"{p['capacidad']} litros"))
    if p["motor"]:
        filas.append(("Motor", MOTORES[p["motor"]]))
    if p.get("sku"):
        filas.append(("Código", p["sku"]))
    tabla = "".join(f"<tr><th scope=\"row\">{escape(k)}</th><td>{escape(str(v))}</td></tr>" for k, v in filas)
    if plantilla_worker:
        tabla, rel, foto_html = "{{tabla_html}}", "{{relacionados_html}}", "{{foto_html}}"
    else:
        relacionados = [x for x in PRODUCTOS if x["categoria"] == p["categoria"] and x["slug"] != p["slug"]]
        relacionados.sort(key=lambda x: (x["tipo"] != p["tipo"], abs((x["capacidad"] or 0) - (p["capacidad"] or 0))))
        rel = "".join(tarjeta(x) for x in relacionados[:4])
        foto_html = img(p['imagen'], p['nombre'], SIZES_FICHA, prioridad=True)
    cuerpo = f"""<div class="contenedor">
{migas([("/", "Inicio"), ("/categoria-producto/" + cat["slug"] + "/", cat["corto"]), (None, p["nombre"])])}
<div class="ficha">
<div class="ficha-foto">{foto_html}</div>
<div class="ficha-info">
<p class="antetitulo">{escape(cat['corto'])}</p>
<h1>{escape(p['nombre'])}</h1>
<p class="ficha-precio"><span class="precio-valor" data-precio="{p['slug']}">{precio_vis}</span>{etiquetas} <span class="por-unidad">c/u</span></p>
<ul class="sellos"><li>{icono("taller")} Fabricado en Maipú</li><li>{icono("reloj")} 3 a 5 días hábiles</li><li>{icono("camion")} Despacho a todo Chile</li></ul>
<div class="comprar">
<div class="cantidad"><label for="cantidad">Cantidad</label>
<div class="paso"><button type="button" data-paso="-1" aria-label="Quitar uno" hidden>−</button><input id="cantidad" type="number" inputmode="numeric" min="1" max="999" value="1"><button type="button" data-paso="1" aria-label="Agregar uno" hidden>+</button></div></div>
<button class="btn btn-negro btn-grande agregar" type="button" data-agregar="{p['slug']}" data-agotado="{agotado}" hidden>{icono("carrito")} Agregar al carrito</button>
<p class="agregado" id="agregado" role="status" hidden><span id="agregado-texto"></span> <a href="{u('/carrito/')}">Ver el carrito</a></p>
{enlace_cotizar("btn btn-wa btn-grande", "Cotizar por WhatsApp")}
<a class="btn btn-borde btn-grande" href="tel:{TELEFONOS[0][0]}">{icono("telefono")} Llamar</a>
</div>
<p class="nota">Si cotizas por WhatsApp o teléfono, te confirmamos disponibilidad, despacho y forma de pago.</p>
</div>
</div>

<section class="ficha-detalle">
<div>
<h2>Descripción</h2>
<p>{escape(p['descripcion'])}</p>
{por_confirmar('<p class="por-confirmar">[Ficha técnica completa (dimensiones, peso, motor, voltaje) por confirmar con Corvimet.]</p>')}
</div>
<div>
<h2>Características</h2>
<table class="tabla">{tabla}</table>
<div class="entrega"><h3>{icono("camion")} Entrega</h3><p>Fabricación de 3 a 5 días hábiles. Santiago: 1 día hábil. Regiones: por transportista. <a href="{u('/politica-de-entrega/')}">Ver política de entrega</a></p></div>
</div>
</section>

<section class="seccion relacionados">
<h2 class="titulo">También te puede servir</h2>
<ul class="grilla">{rel}</ul>
</section>
</div>"""
    desc = SEO["paginas"].get(f"/producto/{p['slug']}/", {}).get("descripcion", p["descripcion"])
    ruta = f"/producto/{p['slug']}/"
    foto = "{{imagen}}" if plantilla_worker else imagen_grande(p["imagen"])
    producto = {
        "@type": "Product", "@id": absoluta(ruta) + "#producto", "name": p["nombre"], "description": desc,
        "image": [foto], "url": absoluta(ruta), "sku": p["sku"], "brand": {"@type": "Brand", "name": "Corvimet"},
        "category": cat["nombre"],
        # Se fabrican a pedido y siempre se pueden comprar; Google no admite MadeToOrder.
        "offers": {"@type": "Offer", "url": absoluta(ruta), "price": precio_num, "priceCurrency": "CLP",
                   "availability": "https://schema.org/InStock",
                   "itemCondition": "https://schema.org/NewCondition",
                   "seller": {"@type": "Organization", "name": "Corvimet", "url": absoluta("/")}},
    }
    if not p.get("sku"):
        del producto["sku"]
    bc = ld_migas([("/", "Inicio"), ("/categoria-producto/" + cat["slug"] + "/", cat["corto"]), (ruta, p["nombre"])])
    # En la plantilla, el Worker reemplaza el JSON-LD completo (src/plantillas.ts).
    pagina(ruta, f"{p['nombre']} | Corvimet", desc, cuerpo,
           barra=enlace_cotizar("btn btn-wa", "Cotizar"), ld=(producto, bc), og_tipo="product", imagen=foto,
           archivo=os.path.join("_plantillas", "producto.tpl") if plantilla_worker else None,
           plantilla=plantilla_worker)


def plantillas_worker():
    """Plantillas que usa el Worker cuando D1 responde (src/plantillas.ts): ficha, tarjeta y un manifiesto con
    las categorías y los tamaños publicados de las fotos de WordPress (image_base en D1).
    Se publican en public/_plantillas/, que el Worker no deja ver desde afuera."""
    marcas = {"slug": "{{slug}}", "nombre": "{{nombre}}", "tipo": "{{tipo}}", "capacidad": None, "motor": None,
              "sku": None, "descripcion": "{{descripcion}}", "categoria": None}
    ficha(marcas, plantilla_worker=True)
    destino = os.path.join(OUT, "_plantillas")
    with open(os.path.join(destino, "tarjeta.tpl"), "w", encoding="utf-8", newline="\n") as f:
        f.write(plantilla_tarjeta())
    bases = {p["imagen"] for p in PRODUCTOS}
    manifiesto = {
        "categorias": [{"slug": c["slug"], "nombre": c["nombre"], "corto": c["corto"]} for c in CATALOGO["categorias"]],
        "imagenes": {b: [list(v) for v in variantes(b)] for b in sorted(bases)},
        "imagen_defecto": absoluta(SEO["imagen"]),
        "motores": MOTORES,
    }
    with open(os.path.join(destino, "catalogo.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifiesto, f, ensure_ascii=False, separators=(",", ":"))


def politica():
    pag = CONTENIDO["paginas"]["politica-de-entrega"]
    cuerpo = f"""<div class="contenedor angosto">
{migas([("/", "Inicio"), (None, pag["titulo"])])}
<h1 class="titulo-pagina">{escape(pag["titulo"])}</h1>
<div class="texto">{pag["html"]}</div>
</div>"""
    pagina("/politica-de-entrega/", f"{pag['titulo']} | Corvimet", pag["descripcion"], cuerpo,
           ld=(ld_migas([("/", "Inicio"), ("/politica-de-entrega/", pag["titulo"])]),))


def carrito():
    """/carrito/: carrito y pago en una sola página (5 campos). Los datos los pone /api/carrito (src/tienda.ts)."""
    def campo(nombre, etiqueta, atributos):
        return (f'<p><label for="co-{nombre}">{etiqueta}</label><input id="co-{nombre}" name="{nombre}" {atributos} '
                f'aria-describedby="error-{nombre}" required><span class="campo-error" id="error-{nombre}"></span></p>')
    cuerpo = f"""<div class="contenedor">
{migas([("/", "Inicio"), ("/tienda/", "Tienda"), (None, "Carrito")])}
<h1 class="titulo-pagina">Tu carrito</h1>
<noscript><p class="corvimet-estado">El carrito necesita JavaScript. También puedes comprar por WhatsApp al <a href="https://wa.me/{WHATSAPP}">{WA_VISIBLE}</a>.</p></noscript>
<p id="carrito-aviso" class="corvimet-estado" role="status" aria-live="polite"></p>
<p id="carrito-cargando" class="intro">Cargando tu carrito…</p>
<div id="carrito-vacio" class="vacio" hidden><p>Tu carrito está vacío.</p>
<p><a class="btn btn-negro" href="{u('/tienda/')}">Ver productos {icono("flecha")}</a></p></div>
<div id="carrito-lleno" class="carrito" hidden>
<section aria-labelledby="t-lineas">
<h2 id="t-lineas">Productos</h2>
<ul class="lineas" id="lineas"></ul>
<p class="total"><span>Total</span> <strong id="total"></strong></p>
<p class="nota">El despacho no está incluido: lo coordinamos contigo después de la compra. <a href="{u('/politica-de-entrega/')}">Ver política de entrega</a></p>
<p><a class="btn btn-wa" id="carrito-wa" data-wa="https://wa.me/{WHATSAPP}?text=" href="{wa("Hola, quiero cotizar un equipo.")}" target="_blank" rel="noopener noreferrer">{icono("whatsapp")} Cotizar este carrito</a></p>
</section>
<section class="caja" aria-labelledby="t-pago">
<h2 id="t-pago">Tus datos y pago</h2>
<p id="pago-cerrado" hidden>El pago en línea todavía no está disponible. Envíanos tu carrito por WhatsApp y te ayudamos a comprar.</p>
<p id="pago-prueba" class="prueba" hidden><strong>Tienda de prueba:</strong> no se cobra ni se despacha nada.</p>
<form class="form" id="compra" data-sitekey="{CONTENIDO["contacto"]["sitekey"]}" novalidate>
{campo("nombre", "Nombre o razón social", 'type="text" autocomplete="name" maxlength="100"')}
{campo("rut", "RUT", 'type="text" autocomplete="off" maxlength="14" placeholder="12.345.678-5"')}
{campo("email", "Correo", 'type="email" autocomplete="email" maxlength="254"')}
{campo("telefono", "Teléfono", 'type="tel" autocomplete="tel" maxlength="30"')}
{campo("direccion", "Dirección de despacho", 'type="text" autocomplete="street-address" maxlength="200" placeholder="Calle, número, comuna y región"')}
<div class="turnstile" id="compra-turnstile"></div>
<button class="btn btn-negro btn-grande" id="pagar" type="submit">Pagar con Flow</button>
<div class="corvimet-estado" id="compra-estado" role="status" aria-live="polite"></div>
<p class="nota">Pagas con tarjeta de débito o crédito en la página de Flow. Corvimet no ve ni guarda los datos de tu tarjeta. Usamos tus datos solo para el pedido, el despacho y el documento de venta.</p>
</form>
</section>
</div>
</div>"""
    pagina("/carrito/", "Tu carrito | Corvimet", "Revisa tu carrito y paga en línea.", cuerpo, (RECURSOS["carrito.js"],),
           archivo=os.path.join(SIN_INDEXAR[0], "index.html"))


def resultado():
    """/pedido/resultado/: a dónde vuelve el comprador desde Flow."""
    cuerpo = f"""<div class="contenedor angosto">
<div id="resultado" class="resultado-caja" role="status" aria-live="polite">
<h1 class="titulo-pagina" id="resultado-titulo">Consultando tu pedido…</h1>
<p class="intro" id="resultado-texto"></p>
</div>
<p id="resultado-prueba" class="prueba" hidden><strong>Tienda de prueba:</strong> no se cobró ni se despachará nada.</p>
<div id="resultado-detalle" class="caja" hidden>
<h2>Pedido <span id="resultado-numero"></span></h2>
<ul class="lista-simple" id="resultado-items"></ul>
<p class="total"><span>Total</span> <strong id="resultado-total"></strong></p>
</div>
<noscript><p>Para ver el estado de tu pedido necesitas JavaScript. También puedes escribirnos por WhatsApp.</p></noscript>
<p class="acciones-fila"><a class="btn btn-negro" id="resultado-reintentar" href="{u('/carrito/')}" hidden>Volver al carrito</a>
<a class="btn btn-wa" id="resultado-wa" data-wa="https://wa.me/{WHATSAPP}?text=" href="{wa("Hola, consulto por mi pedido.")}" target="_blank" rel="noopener noreferrer">{icono("whatsapp")} Consultar por WhatsApp</a></p>
</div>"""
    pagina("/pedido/resultado/", "Tu pedido | Corvimet", "Estado de tu pedido.", cuerpo, (RECURSOS["pedido.js"],),
           archivo=os.path.join(SIN_INDEXAR[1], "index.html"))


RECURSOS = {}  # "corvimet.css" -> "/assets/diseno/corvimet.<huella>.css"


def publicar_recursos():
    """CSS y JS con la huella del contenido en el nombre: _headers los sirve como inmutables (1 año)."""
    destino = os.path.join(OUT, "assets", "diseno")
    if os.path.isdir(destino):
        shutil.rmtree(destino)
    os.makedirs(destino)
    for fn in ("corvimet.css", "corvimet.js", "carrito.js", "pedido.js"):
        with open(os.path.join(CONFIG, "diseno", fn), "rb") as f:
            datos = f.read()
        base, ext = os.path.splitext(fn)
        nombre = f"{base}.{hashlib.sha256(datos).hexdigest()[:10]}{ext}"
        with open(os.path.join(destino, nombre), "wb") as f:
            f.write(datos)
        RECURSOS[fn] = f"/assets/diseno/{nombre}"
    recortar_portada(destino)


PORTADA_MOVIL = []  # [(url, ancho, alto)] del recorte apaisado de la foto de portada


def recortar_portada(destino: str):
    """Recorte 2:1 de la foto de portada para el celular: allí se muestra apaisada y la original
    es vertical (más de la mitad de lo descargado no se veía)."""
    origen = os.path.join(OUT, FOTO_PORTADA.lstrip("/") + ".webp")
    with open(origen, "rb") as f:
        huella = hashlib.sha256(f.read()).hexdigest()[:10]
    with Image.open(origen) as im:
        W, H = im.size
        alto = W // 2
        arriba = round((H - alto) * 0.18)  # mismo encuadre que object-position: 50% 18%
        recorte = im.convert("RGB").crop((0, arriba, W, arriba + alto))
        for ancho in (480, 768, 1024):
            if ancho > W:
                continue
            nombre = f"portada-movil-{ancho}x{ancho // 2}.{huella}.webp"
            recorte.resize((ancho, ancho // 2), Image.LANCZOS).save(
                os.path.join(destino, nombre), "WEBP", quality=78, method=6)
            PORTADA_MOVIL.append((f"/assets/diseno/{nombre}", ancho, ancho // 2))


def generar():
    publicar_recursos()
    portada()
    tienda()
    for p in PRODUCTOS:
        ficha(p)
    politica()
    carrito()
    resultado()
    if not VISTA_PREVIA:
        plantillas_worker()
        no_encontrada()
        retirar_wordpress()
        podar_recursos()
        escribir_sitemap()
    print(f"diseño nuevo: {stats['paginas']} páginas en {PREFIJO or '/'}")


def no_encontrada():
    cuerpo = f"""<div class="contenedor angosto">
<h1 class="titulo-pagina">No encontramos esta página</h1>
<p class="intro">Puede que la dirección haya cambiado. Busca el equipo que necesitas o escríbenos.</p>
<form class="buscador" action="/tienda/" method="get" role="search">
<label for="b-404" class="oculto">Buscar productos</label>
<input id="b-404" name="q" type="search" placeholder="Busca: 400L, bencinera, molde…" autocomplete="off">
<button type="submit" aria-label="Buscar">{icono("buscar")}</button>
</form>
<p><a class="btn btn-negro" href="/tienda/">Ver todos los productos {icono("flecha")}</a></p>
</div>"""
    pagina("/404/", "Página no encontrada | Corvimet", "La página que buscas no existe.", cuerpo, archivo="404.html")


def retirar_wordpress():
    """Sin vista previa, las páginas de WordPress que el diseño nuevo no reemplaza dejan de publicarse
    (sus URL redirigen con 301 en config/_redirects). Las demás ya quedaron sobrescritas."""
    for rel in SIN_REEMPLAZO:
        ruta = os.path.join(OUT, rel)
        if os.path.isdir(ruta):
            shutil.rmtree(ruta)
    vistas = {os.path.join(OUT, u(r).strip("/").replace("/", os.sep), "index.html") for r in URLS}
    vistas |= {os.path.join(OUT, r, "index.html") for r in SIN_INDEXAR}
    for dp, _, files in os.walk(OUT):
        if "index.html" in files and os.path.join(dp, "index.html") not in vistas:
            raise SystemExit(f"diseno.py: página de WordPress sin reemplazo: {os.path.relpath(dp, OUT)}")


# Recursos de WordPress (tema, plugins, Elementor, jQuery, fuentes de Google) que ninguna página nueva usa
RECURSOS_WORDPRESS = ("wp-includes", "wp-admin", "_ext", os.path.join("assets", "inline"),
                      os.path.join("wp-content", "plugins"), os.path.join("wp-content", "themes"),
                      os.path.join("wp-content", "uploads", "elementor"),
                      os.path.join("wp-content", "uploads", "astra-addon"))
# En uploads solo quedan fotos: se mantienen todas, también las que ya no se usan, para no romper
# las URL que Google Imágenes ya tiene indexadas (decisión del 2026-12-06)
FOTOS = (".jpg", ".jpeg", ".png", ".gif", ".webp")
REF_LOCAL = re.compile(r'''(?:src|href|srcset|content)=["']([^"']+)''')


def podar_recursos():
    """Sin vista previa, deja de publicar el código de WordPress: solo quedan las páginas nuevas,
    sus recursos (/assets/diseno/ y lo que referencian) y las fotos de /wp-content/uploads/."""
    antes = sum(len(f) for _, _, f in os.walk(OUT))
    for rel in RECURSOS_WORDPRESS:
        ruta = os.path.join(OUT, rel)
        if os.path.isdir(ruta):
            shutil.rmtree(ruta)
    for dp, _, files in os.walk(os.path.join(OUT, "wp-content", "uploads")):
        for fn in files:
            if not fn.lower().endswith(FOTOS):
                os.remove(os.path.join(dp, fn))
    # /assets/*.css y *.js de la copia de WordPress: se quitan los que ninguna página usa
    usados = set()
    for dp, _, files in os.walk(OUT):
        for fn in files:
            if fn.endswith(".html"):
                with open(os.path.join(dp, fn), encoding="utf-8") as f:
                    for ref in REF_LOCAL.findall(f.read()):
                        usados.update(r.strip().split(" ")[0] for r in ref.split(","))
    carpeta = os.path.join(OUT, "assets")
    for fn in os.listdir(carpeta):
        if os.path.isfile(os.path.join(carpeta, fn)) and f"/assets/{fn}" not in usados:
            os.remove(os.path.join(carpeta, fn))
    for dp, dirs, files in os.walk(OUT, topdown=False):
        if not dirs and not files and dp != OUT:
            os.rmdir(dp)
    despues = sum(len(f) for _, _, f in os.walk(OUT))
    print(f"recursos de WordPress retirados: {antes - despues} archivos (quedan {despues})")


def escribir_sitemap():
    filas = "".join(f"  <url><loc>{absoluta(r)}</loc></url>\n" for r in URLS)
    with open(os.path.join(OUT, "sitemap.xml"), "w", encoding="utf-8", newline="\n") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n'
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + filas + "</urlset>\n")


if __name__ == "__main__":
    generar()
