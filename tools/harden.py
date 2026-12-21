"""Construye public/ (sitio publicable y endurecido) a partir de la copia en bruto site/.

- Extrae todo <script> y <style> en línea a archivos con nombre por hash (assets/inline/),
  para que la CSP no necesite 'unsafe-inline' ni hashes.
- Elimina huellas de WordPress, emojis remotos, speculation rules y enlaces a feeds/API.
- Reescribe los recursos externos restantes (Google Fonts, Gravatar) a copias locales.
- Aplica las correcciones de contenido de config/contenido.json (traducciones, tildes,
  páginas excluidas, direcciones renombradas y enlaces).
- Genera _headers, _redirects, robots.txt y .well-known/security.txt.

Uso: python tools/harden.py
"""
import hashlib, json, os, re, shutil, sys
from datetime import date, timedelta
from urllib.parse import quote, urljoin
from bs4 import BeautifulSoup, Comment

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mirror import local_rel, norm  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(REPO, "site")
OUT = os.path.join(REPO, "public")
CONFIG = os.path.join(REPO, "config")
BASE = "https://corvimet.cl/"

with open(os.path.join(CONFIG, "contenido.json"), encoding="utf-8") as _f:
    CONTENIDO = json.load(_f)

# Rutas que no se publican (no aportan al sitio estático o filtran información)
# /author/admin/ revela el usuario de WordPress; el resto son páginas de plantilla (config/contenido.json)
EXCLUDE_DIRS = ("author", *CONTENIDO["excluir"])
RENAMES = {k.replace("/", os.sep): v.replace("/", os.sep) for k, v in CONTENIDO["renombrar"].items()}
TEXTOS = CONTENIDO["textos"]
PATRONES = [(re.compile(a), b) for a, b in CONTENIDO["patrones"]]
PALABRAS = re.compile(r"\b(" + "|".join(map(re.escape, CONTENIDO["palabras"])) + r")\b")
ENLACES = CONTENIDO["enlaces"]
REEMPLAZOS = [(re.compile(a), b) for a, b in CONTENIDO["reemplazos"]]


def reemplazar(texto: str) -> str:
    """Reemplazos globales (WhatsApp, correo) sobre HTML, JS y CSS."""
    for rx, rep in REEMPLAZOS:
        texto = rx.sub(rep, texto)
    return texto
TEXT_ATTRS = ("aria-label", "placeholder", "title", "alt")
EXCLUDE_FILES = re.compile(r"^(_mirror_manifest\.json|wp-sitemap.*\.(xml|xsl)|robots\.txt)$")

ALLOWED_FRAME_HOSTS = ("maps.google.com", "www.google.com")
DROP_LINK_REL = {"edituri", "wlwmanifest", "pingback", "shortlink", "profile",
                 "https://api.w.org/", "dns-prefetch", "preconnect", "alternate"}

stats = {"scripts": 0, "styles": 0, "pages": 0, "removed": 0, "textos": 0}


def h(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:20]


def strip_domain(t: str) -> str:
    t = re.sub(r"https?:\\/\\/(?:www\.)?corvimet\.cl", "", t)
    t = re.sub(r"(?:https?:)?//(?:www\.)?corvimet\.cl(?=[/\"'\s?#)<]|$)", "", t)
    t = re.sub(r"(?:https:)?//fonts\.gstatic\.com/", "/_ext/fonts.gstatic.com/", t)
    return re.sub(r"https?:/+(?=_ext/)", "/", t)  # restos "https:/_ext/" del mirror


def write_inline(text: str, ext: str) -> str:
    data = reemplazar(strip_domain(text)).strip().encode("utf-8")
    name = f"{h(data)}.{ext}"
    path = os.path.join(OUT, "assets", "inline", name)
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(data + b"\n")
    return f"/assets/inline/{name}"


def localize(url: str, page_url: str):
    """Devuelve la ruta local (/...) de un recurso externo si existe en la copia."""
    if not url or url.startswith(("data:", "#", "mailto:", "tel:")):
        return None
    absu = urljoin(page_url, url)
    if not absu.startswith("http"):
        return None
    rel = local_rel(norm(absu))
    return rel if os.path.exists(os.path.join(SRC, *rel.lstrip("/").split("/"))) else None


def traducir(texto: str) -> str:
    """Traduce un texto visible: coincidencia exacta, luego patrones y por último tildes."""
    core = texto.strip()
    if not core:
        return texto
    nuevo = TEXTOS.get(core)
    if nuevo is None:
        nuevo = core
        for rx, rep in PATRONES:
            nuevo = rx.sub(rep, nuevo)
    nuevo = PALABRAS.sub(lambda m: CONTENIDO["palabras"][m.group(1)], nuevo)
    if nuevo == core:
        return texto
    stats["textos"] += 1
    i = texto.find(core)
    return texto[:i] + nuevo + texto[i + len(core):]


def corregir_enlace(url: str) -> str:
    m = re.match(r"^((?:https?:)?//(?:www\.)?corvimet\.cl)?([^?#]*)(.*)$", url)
    if m.group(2) in ENLACES:
        return ENLACES[m.group(2)] + m.group(3)
    return url


def corregir_contenido(soup):
    """Etapa 1: traducciones, tildes, enlaces y elementos sin backend (config/contenido.json)."""
    for sel in CONTENIDO["eliminar"]:
        for el in soup.select(sel):
            el.decompose(); stats["removed"] += 1
    for node in soup.find_all(string=True):
        if isinstance(node, Comment) or node.parent.name in ("script", "style"):
            continue
        nuevo = traducir(str(node))
        if nuevo != str(node):
            node.replace_with(nuevo)
    for tag in soup.find_all(True):
        for attr in TEXT_ATTRS:
            if isinstance(tag.get(attr), str):
                tag[attr] = traducir(tag[attr])
        es_meta_texto = tag.name == "meta" and (tag.get("property", "").startswith("og:")
                                                or tag.get("name") in ("description", "twitter:title"))
        if es_meta_texto and tag.get("content") and not tag["content"].startswith(("http", "/")):
            tag["content"] = traducir(tag["content"])
        if tag.name in ("a", "link") and tag.get("href"):
            tag["href"] = corregir_enlace(tag["href"])
    pie = CONTENIDO["pie"]
    enlaces_pie = soup.select(pie["selector"])
    for a in enlaces_pie:
        a["href"] = pie["href"]
        a.string = pie["texto"]
    if not enlaces_pie:
        # Páginas sin pie del tema (portada de Elementor): se agrega a la lista de contacto, tras el correo
        correo = soup.select_one("li.elementor-icon-list-item a[href^='mailto:']")
        if correo:
            li = correo.find_parent("li")
            nuevo = BeautifulSoup(str(li), "html.parser").li
            a = nuevo.a
            a["href"] = pie["href"]
            texto = a.select_one(".elementor-icon-list-text")
            (texto or a).string = pie["texto"]
            icono = a.select_one(".elementor-icon-list-icon i")
            if icono:
                icono["class"] = ["fas", "fa-truck"]
            li.insert_after(nuevo)
    ubi = CONTENIDO["ubicacion"]
    for iframe in soup.select(ubi["mapa"]):
        iframe["src"] = ubi["mapa_src"]
        iframe["title"] = iframe["aria-label"] = ubi["mapa_titulo"]
    destino = soup.select_one(ubi["insertar_antes"])
    if destino:
        destino.insert_before(BeautifulSoup(ubi["html"], "html.parser"))
    if soup.head:
        soup.head.append(soup.new_tag("link", rel="stylesheet", href="/assets/corvimet.css"))
    for sc in soup.find_all("script", type="application/ld+json"):
        sc.string = PALABRAS.sub(lambda m: CONTENIDO["palabras"][m.group(1)], sc.string or "")


ICONO_WHATSAPP = (
    '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="20" height="20">'
    '<path fill="currentColor" d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15'
    '-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07'
    '-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61'
    '-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88'
    ' 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.09 1.76-.72'
    ' 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.04 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31'
    'l-.34-.2-3.56.93.95-3.47-.22-.36a9.43 9.43 0 0 1-1.45-5.03c0-5.2 4.24-9.44 9.44-9.44 2.52 0'
    ' 4.89.98 6.67 2.77a9.37 9.37 0 0 1 2.76 6.68c0 5.2-4.24 9.43-9.44 9.43zm8.03-17.46A11.27 11.27 0'
    ' 0 0 12.04.72C5.78.72.68 5.82.68 12.08c0 2 .52 3.96 1.52 5.68L.58 23.28l5.64-1.48a11.33 11.33 0'
    ' 0 0 5.42 1.38h.01c6.26 0 11.36-5.1 11.36-11.36 0-3.03-1.18-5.89-3.33-8.03z"/></svg>'
)


def agregar_cotizar(soup, page_url: str):
    """Etapa 2: botón "Cotizar por WhatsApp" en las fichas de producto (config/contenido.json).

    El enlace funciona sin JS (cantidad 1); /assets/corvimet-cotizar.js actualiza la cantidad.
    El mensaje se guarda codificado para que el paso 5 (dominio → raíz relativa) no toque la URL.
    """
    form = soup.select_one(".summary form.cart")
    titulo = soup.select_one(".summary h1.product_title")
    precio = soup.select_one(".summary p.price")
    if not (form and titulo and precio):
        return
    cfg = CONTENIDO["cotizar"]
    importe = (precio.ins or precio).select(".amount")
    precio_txt = re.sub(r"\s+", "", (importe[-1] if importe else precio).get_text())
    mensaje = cfg["mensaje"].format(producto=titulo.get_text(" ", strip=True), precio=precio_txt,
                                    cantidad="{cantidad}", url=page_url)
    plantilla = quote(mensaje, safe="")
    base = f"https://wa.me/{cfg['whatsapp']}?text="
    a = soup.new_tag("a", attrs={
        "class": "corvimet-cotizar", "href": base + plantilla.replace("%7Bcantidad%7D", "1"),
        "target": "_blank", "rel": "noopener noreferrer",
        "data-wa": base, "data-mensaje": plantilla,
    })
    a.append(BeautifulSoup(ICONO_WHATSAPP, "html.parser"))
    a.append(soup.new_tag("span"))
    a.span.string = cfg["texto"]
    form.insert_after(a)
    soup.body.append(soup.new_tag("script", src="/assets/corvimet-cotizar.js", defer=""))


def campo_contacto(tipo_css: str, ancho: int, id_: str, etiqueta: str, control: str, requerido: bool) -> str:
    """Grupo de campo con las clases de Elementor (mismo aspecto que el formulario original)."""
    req = " elementor-field-required" if requerido else ""
    return (f'<div class="elementor-field-type-{tipo_css} elementor-field-group elementor-column '
            f'elementor-col-{ancho}{req}"><label class="elementor-field-label elementor-screen-only" '
            f'for="{id_}">{etiqueta}</label>{control}</div>')


def formulario_contacto(sitekey: str) -> str:
    entrada = 'class="elementor-field elementor-size-sm elementor-field-textual"'
    campos = "".join([
        campo_contacto("text", 50, "cf-nombre", "Nombre",
                       f'<input {entrada} id="cf-nombre" name="nombre" type="text" placeholder="Nombre" '
                       f'autocomplete="name" minlength="2" maxlength="100" required>', True),
        campo_contacto("tel", 50, "cf-telefono", "Teléfono (opcional)",
                       f'<input {entrada} id="cf-telefono" name="telefono" type="tel" '
                       f'placeholder="Teléfono (opcional)" autocomplete="tel" maxlength="30">', False),
        campo_contacto("email", 100, "cf-email", "Correo",
                       f'<input {entrada} id="cf-email" name="email" type="email" placeholder="Correo" '
                       f'autocomplete="email" maxlength="254" required>', True),
        campo_contacto("textarea", 100, "cf-mensaje", "Mensaje",
                       '<textarea class="elementor-field-textual elementor-field elementor-size-sm" id="cf-mensaje" '
                       'name="mensaje" rows="4" placeholder="Mensaje" minlength="5" maxlength="3000" required>'
                       '</textarea>', True),
    ])
    return (
        f'<form class="elementor-form corvimet-contacto" id="corvimet-contacto" method="post" '
        f'action="/api/contact" data-sitekey="{sitekey}">'
        '<div class="elementor-form-fields-wrapper elementor-labels-">'
        + campos +
        # Campo trampa: fuera de la pantalla; las personas no lo ven ni llegan con el tabulador
        '<div class="corvimet-trampa" aria-hidden="true"><label for="cf-sitio-web">No completar</label>'
        '<input id="cf-sitio-web" name="sitio_web" type="text" tabindex="-1" autocomplete="off"></div>'
        '<div class="elementor-field-group elementor-column elementor-col-100 corvimet-turnstile" '
        'id="corvimet-turnstile"></div>'
        '<div class="elementor-field-group elementor-column elementor-field-type-submit elementor-col-100 '
        'e-form__buttons"><button class="elementor-button elementor-size-sm" type="submit">'
        '<span class="elementor-button-text">Enviar mensaje</span></button></div>'
        '<div class="elementor-column elementor-col-100 corvimet-estado" id="corvimet-estado" role="status" '
        'aria-live="polite"></div>'
        '<noscript><p class="corvimet-estado">Para enviar el formulario necesitas JavaScript. También puedes '
        'escribirnos por WhatsApp al <a href="https://wa.me/56941058461">+56 9 4105 8461</a> o a '
        '<a href="mailto:corvimet.trompos@gmail.com">corvimet.trompos@gmail.com</a>.</p></noscript>'
        '</div></form>'
    )


def agregar_contacto(soup):
    """Etapa 2: reemplaza el formulario de Elementor Pro (sin backend) por el propio (config/contenido.json)."""
    cfg = CONTENIDO["contacto"]
    viejo = soup.select_one(cfg["selector"])
    if not viejo:
        return
    widget = viejo.find_parent(attrs={"data-widget_type": True})
    if widget:
        del widget["data-widget_type"]  # así el JS de Elementor Pro no toma el formulario
    viejo.replace_with(BeautifulSoup(formulario_contacto(cfg["sitekey"]), "html.parser"))
    soup.body.append(soup.new_tag("script", src="/assets/corvimet-contacto.js", defer=""))
    stats["formularios"] = stats.get("formularios", 0) + 1


def harden_html(path_in: str, path_out: str, page_url: str):
    with open(path_in, encoding="utf-8", errors="replace") as f:
        soup = BeautifulSoup(f.read(), "html.parser")

    # 1. Huellas y metadatos de WordPress
    for m in soup.find_all("meta", attrs={"name": re.compile("^generator$", re.I)}):
        m.decompose(); stats["removed"] += 1
    for link in soup.find_all("link"):
        rels = {r.lower() for r in (link.get("rel") or [])}
        if rels & DROP_LINK_REL:
            link.decompose(); stats["removed"] += 1
    for c in soup.find_all(string=lambda s: isinstance(s, Comment)):
        c.extract()

    # 1b. Correcciones de contenido (etapa 1)
    corregir_contenido(soup)
    agregar_cotizar(soup, page_url)
    agregar_contacto(soup)

    # 2. Scripts: quitar emojis y speculationrules, externalizar los inline ejecutables
    for sc in soup.find_all("script"):
        stype = (sc.get("type") or "text/javascript").lower()
        sid = sc.get("id") or ""
        body = sc.string or sc.get_text() or ""
        if stype == "speculationrules" or sid.startswith(("wp-emoji", "wc-cart-fragments")) or \
                "cart-fragments" in (sc.get("src") or "") or \
                (stype == "module" and "wp-emoji" in body) or "wpemoji" in body.lower():
            sc.decompose(); stats["removed"] += 1; continue
        if sc.get("src"):
            loc = localize(sc["src"], page_url)
            if loc:
                sc["src"] = loc
            continue
        if stype in ("text/javascript", "application/javascript", "module", "text/ecmascript"):
            if not body.strip():
                sc.decompose(); continue
            new = soup.new_tag("script", src=write_inline(body, "js"))
            if stype == "module":
                new["type"] = "module"
            if sid:
                new["id"] = sid
            sc.replace_with(new); stats["scripts"] += 1
        # application/json, ld+json, text/template: son datos, la CSP no los bloquea

    # 3. <style> en línea -> hoja externa (mismo lugar = misma cascada)
    for st in soup.find_all("style"):
        css = st.get_text()
        if not css.strip():
            st.decompose(); continue
        attrs = {"rel": "stylesheet", "href": write_inline(css, "css")}
        if st.get("media"):
            attrs["media"] = st["media"]
        if st.get("id"):
            attrs["id"] = st["id"]
        st.replace_with(soup.new_tag("link", attrs=attrs)); stats["styles"] += 1

    # 4. Recursos externos -> locales; enlaces externos seguros
    for tag in soup.find_all(["link", "img", "source", "a", "iframe"]):
        for attr in ("href", "src"):
            v = tag.get(attr)
            if not v or not re.match(r"^(https?:)?//", v):
                continue
            if tag.name == "a":
                if "corvimet.cl" not in v:
                    rel = set(tag.get("rel") or []) | {"noopener", "noreferrer"}
                    tag["rel"] = sorted(rel)
                continue
            if tag.name == "iframe":
                host = re.sub(r"^(https?:)?//", "", v).split("/")[0]
                if host in ALLOWED_FRAME_HOSTS:
                    tag[attr] = "https:" + v if v.startswith("//") else v
                    tag["sandbox"] = "allow-scripts allow-same-origin allow-popups"
                    tag["referrerpolicy"] = "no-referrer"
                    tag["loading"] = "lazy"
                continue
            loc = localize(v, page_url)
            if loc:
                tag[attr] = loc
        for attr in ("srcset",):
            v = tag.get(attr)
            if v and "//" in v:
                parts = []
                for p in v.split(","):
                    bits = p.strip().split(" ", 1)
                    loc = localize(bits[0], page_url) if bits[0] else None
                    parts.append(" ".join([loc or bits[0]] + bits[1:]))
                tag[attr] = ", ".join(parts)

    html = str(soup)
    # 5. Dominio absoluto -> raíz relativa (incluye JSON escapado)
    html = re.sub(r"https?:\\/\\/(?:www\.)?corvimet\.cl", "", html)
    html = re.sub(r"(?:https?:)?//(?:www\.)?corvimet\.cl(?=[/\"'\s?#)<]|$)", "", html)
    html = reemplazar(html)
    # Direcciones renombradas también dentro de JSON y JSON-LD (escapadas o no)
    for viejo, nuevo in ENLACES.items():
        if viejo.startswith("/producto/"):
            html = html.replace(viejo, nuevo).replace(viejo.replace("/", "\\/"), nuevo.replace("/", "\\/"))
    os.makedirs(os.path.dirname(path_out), exist_ok=True)
    with open(path_out, "w", encoding="utf-8", newline="\n") as f:
        f.write(html)
    stats["pages"] += 1


def copy_tree():
    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    for dp, dirs, files in os.walk(SRC):
        rel_dir = os.path.relpath(dp, SRC)
        top = rel_dir.split(os.sep)[0]
        if top in EXCLUDE_DIRS:
            continue
        for viejo, nuevo in RENAMES.items():
            if rel_dir == viejo or rel_dir.startswith(viejo + os.sep):
                rel_dir = nuevo + rel_dir[len(viejo):]
        for fn in files:
            if rel_dir == "." and EXCLUDE_FILES.match(fn):
                continue
            src = os.path.join(dp, fn)
            dst = os.path.join(OUT, rel_dir, fn)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            if fn.endswith(".html"):
                url_path = "/" + rel_dir.replace(os.sep, "/").strip("./") + "/"
                url_path = url_path.replace("//", "/")
                harden_html(src, dst, urljoin(BASE, url_path.lstrip("/")))
            else:
                shutil.copy2(src, dst)
                # "font.woff2?5.11.0" se guardó como "font_<hash>.woff2"; un servidor estático
                # ignora la query, así que también se publica con el nombre original.
                m = re.match(r"^(.+)_[0-9a-f]{8}(\.[A-Za-z0-9]+)$", fn)
                if m and not os.path.exists(os.path.join(dp, m.group(1) + m.group(2))):
                    shutil.copy2(src, os.path.join(OUT, rel_dir, m.group(1) + m.group(2)))
                if fn.endswith(".css"):
                    fix_css(dst)


def fix_css(path):
    with open(path, encoding="utf-8", errors="replace") as f:
        t = f.read()
    o = t
    t = reemplazar(strip_domain(t))
    if t != o:
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(t)


def crear_paginas():
    """Páginas nuevas a partir de una página publicada que sirve de plantilla (config/contenido.json)."""
    for slug, pag in CONTENIDO["paginas"].items():
        with open(os.path.join(OUT, pag["plantilla"], "index.html"), encoding="utf-8") as f:
            soup = BeautifulSoup(f.read(), "html.parser")
        url = f"/{slug}/"
        soup.title.string = f"{pag['titulo']} – Corvimet"
        soup.select_one("h1.entry-title").string = pag["titulo"]
        contenido = soup.select_one(".entry-content")
        contenido.clear()
        contenido.append(BeautifulSoup(pag["html"], "html.parser"))
        canon = soup.find("link", rel="canonical")
        if canon:
            canon["href"] = url
        head = soup.head
        for prop, val in (("og:title", soup.title.string), ("og:url", url), ("og:description", pag["descripcion"])):
            for m in head.find_all("meta", property=prop):
                m["content"] = val
        for m in head.find_all("meta", attrs={"name": "description"}):
            m.decompose()
        head.append(soup.new_tag("meta", attrs={"name": "description", "content": pag["descripcion"]}))
        body = soup.body
        body["class"] = [c for c in body.get("class", []) if not c.startswith(("woocommerce", "page-id-"))]
        dest = os.path.join(OUT, slug, "index.html")
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "w", encoding="utf-8", newline="\n") as f:
            f.write(str(soup))
        stats["pages"] += 1


def write_config_files():
    # _headers y robots.txt viven en config/ (editables) y se copian a public/
    for fn in ("_headers", "_redirects", "robots.txt"):
        shutil.copy2(os.path.join(CONFIG, fn), os.path.join(OUT, fn))
    for fn in ("corvimet.css", "corvimet-cotizar.js", "corvimet-contacto.js"):
        shutil.copy2(os.path.join(CONFIG, fn), os.path.join(OUT, "assets", fn))
    wk = os.path.join(OUT, ".well-known")
    os.makedirs(wk, exist_ok=True)
    expires = (date.today() + timedelta(days=365)).isoformat() + "T00:00:00.000Z"
    with open(os.path.join(CONFIG, "security.txt"), encoding="utf-8") as f:
        sec = f.read().replace("{{EXPIRES}}", expires)
    with open(os.path.join(wk, "security.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(sec)


with open(os.path.join(CONFIG, "seo.json"), encoding="utf-8") as _f:
    SEO = json.load(_f)


def absoluta(u: str) -> str:
    """URL absoluta con el dominio final (canonical, Open Graph, JSON-LD y sitemap)."""
    if re.match(r"^https?://", u):
        return u
    return SEO["base"] + "/" + u.lstrip("/")


def poner_meta(soup, attr: str, clave: str, valor: str):
    for m in soup.head.find_all("meta", attrs={attr: clave}):
        m.decompose()
    soup.head.append(soup.new_tag("meta", attrs={attr: clave, "content": valor}))


def textos_alt(soup, url: str):
    """Texto alternativo para las fotos de producto, categorías y logo (hoy todas con alt vacío)."""
    propio = SEO["paginas"].get(url, {}).get("nombre")
    for img in soup.find_all("img"):
        if img.get("alt"):
            continue
        a = img.find_parent("a")
        destino = re.sub(r"^https?://[^/]+", "", a.get("href", "")) if a else ""
        alt = SEO["paginas"].get(destino, {}).get("nombre") or SEO["categorias_alt"].get(destino)
        if not alt and propio and img.find_parent(class_="woocommerce-product-gallery"):
            alt = propio
        if not alt and "LOGO-CORVIMET" in (img.get("src") or ""):
            alt = "Corvimet"
        if alt:
            img["alt"] = alt; stats["alt"] = stats.get("alt", 0) + 1


def migas(ld_previo, url: str, nombre: str | None):
    """BreadcrumbList de WooCommerce en el formato de Google: 'Inicio' y URL absolutas."""
    for nodo in ld_previo:
        if nodo.get("@type") == "BreadcrumbList":
            items = []
            lista = nodo.get("itemListElement", [])
            for i, el in enumerate(lista, 1):
                item = el.get("item", {})
                nom = item.get("name") or el.get("name") or ""
                if i == 1 and nom.lower() == "home":
                    nom = "Inicio"
                nom = re.sub(r"^Page (\d+)$", r"Página \1", nom)
                destino = item.get("@id") if isinstance(item, dict) else item
                if i == len(lista) and i > 1:
                    # Página actual: la URL viene de la ruta (la corrección de tildes también toca el JSON-LD)
                    destino, nom = url, nombre or nom
                items.append({"@type": "ListItem", "position": i, "name": nom,
                              "item": absoluta(destino or "/")})
            return {"@type": "BreadcrumbList", "itemListElement": items}
    return None


def producto_ld(soup, ld_previo, url: str, cfg: dict):
    woo = next((n for n in ld_previo if n.get("@type") == "Product"), {})
    oferta = (woo.get("offers") or [{}])[0]
    precio = oferta.get("price") or (oferta.get("priceSpecification") or {}).get("price")
    imagenes = [absoluta(a["href"]) for a in soup.select(".woocommerce-product-gallery__image a[href]")]
    if not imagenes and woo.get("image"):
        imagenes = [absoluta(woo["image"])]
    nodo = {
        "@type": "Product", "@id": absoluta(url) + "#producto", "name": cfg["nombre"],
        "description": cfg["descripcion"], "image": imagenes, "url": absoluta(url),
        "brand": {"@type": "Brand", "name": "Corvimet"},
    }
    if woo.get("sku"):
        nodo["sku"] = str(woo["sku"])
    if precio:
        # Los productos se fabrican a pedido y siempre se pueden comprar; Google no admite MadeToOrder.
        nodo["offers"] = {
            "@type": "Offer", "url": absoluta(url), "price": int(float(precio)), "priceCurrency": "CLP",
            "availability": "https://schema.org/InStock", "itemCondition": "https://schema.org/NewCondition",
            "seller": {"@type": "Organization", "name": "Corvimet", "url": absoluta("/")},
        }
    return nodo, (imagenes[0] if imagenes else None)


def rango_precios() -> str:
    """priceRange de LocalBusiness desde el catálogo (config/catalogo.json), para que siga a los precios."""
    with open(os.path.join(CONFIG, "catalogo.json"), encoding="utf-8") as f:
        precios = [p["precio"] for p in json.load(f)["productos"]]
    fmt = lambda n: "$" + f"{n:,}".replace(",", ".")
    return f"{fmt(min(precios))} - {fmt(max(precios))}"


def aplicar_seo(soup, url: str, cfg: dict):
    es_producto = url.startswith("/producto/")
    titulo = cfg.get("titulo") or cfg["nombre"]
    completo = titulo if url == "/" else titulo + SEO["sufijo"]
    soup.title.string = completo
    poner_meta(soup, "name", "description", cfg["descripcion"])
    poner_meta(soup, "name", "robots", "max-image-preview:large")  # indexable (quita noindex heredado)
    canon = soup.head.find("link", rel="canonical")
    if not canon:
        canon = soup.new_tag("link", rel="canonical"); soup.head.append(canon)
    canon["href"] = absoluta(url)

    ld_previo = []
    for sc in soup.find_all("script", type="application/ld+json"):
        try:
            dato = json.loads(sc.string or "{}")
            ld_previo += dato.get("@graph", [dato])
        except ValueError:
            pass
        sc.decompose()
    grafo, imagen = [], None
    if es_producto:
        nodo, imagen = producto_ld(soup, ld_previo, url, cfg)
        grafo.append(nodo)
    if url == "/":
        negocio = dict(SEO["negocio"], **{"@id": absoluta("/") + "#negocio", "url": absoluta("/"),
                                          "logo": absoluta(SEO["imagen"]), "image": absoluta(SEO["imagen"]),
                                          "priceRange": rango_precios()})
        grafo += [negocio, {"@type": "WebSite", "@id": absoluta("/") + "#sitio", "url": absoluta("/"),
                            "name": "Corvimet", "inLanguage": "es-CL", "publisher": {"@id": negocio["@id"]}}]
        cont = soup.select_one('[data-elementor-type="wp-page"]')
        if cont and not soup.find("h1"):
            h1 = soup.new_tag("h1", attrs={"class": "screen-reader-text"})
            h1.string = SEO["h1_portada"]
            cont.insert(0, h1)
    bc = migas(ld_previo, url, cfg.get("nombre"))
    if bc:
        grafo.append(bc)
    if grafo:
        sc = soup.new_tag("script", type="application/ld+json")
        sc.string = json.dumps({"@context": "https://schema.org", "@graph": grafo},
                               ensure_ascii=False).replace("</", "<\\/")
        soup.head.append(sc)

    for m in soup.head.find_all("meta", attrs={"property": re.compile(r"^(og|article|product):")}):
        m.decompose()
    for m in soup.head.find_all("meta", attrs={"name": re.compile(r"^twitter:")}):
        m.decompose()
    for prop, val in (("og:locale", "es_CL"), ("og:site_name", "Corvimet"),
                      ("og:type", "product" if es_producto else "website"), ("og:title", completo),
                      ("og:description", cfg["descripcion"]), ("og:url", absoluta(url)),
                      ("og:image", imagen or absoluta(SEO["imagen"]))):
        soup.head.append(soup.new_tag("meta", attrs={"property": prop, "content": val}))
    poner_meta(soup, "name", "twitter:card", "summary_large_image")
    stats["seo"] = stats.get("seo", 0) + 1


def seo_pass():
    """Etapa 2: SEO on-page sobre el HTML final de public/ (config/seo.json) y sitemap.xml."""
    publicadas = []
    for dp, _, files in os.walk(OUT):
        if "index.html" not in files:
            continue
        rel = os.path.relpath(dp, OUT).replace(os.sep, "/")
        url = "/" if rel == "." else f"/{rel}/"
        path = os.path.join(dp, "index.html")
        with open(path, encoding="utf-8") as f:
            soup = BeautifulSoup(f.read(), "html.parser")
        textos_alt(soup, url)
        cfg = SEO["paginas"].get(url)
        if cfg:
            aplicar_seo(soup, url, cfg)
            publicadas.append(url)
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(str(soup))
    faltan = set(SEO["paginas"]) - set(publicadas)
    if faltan:
        sys.exit(f"config/seo.json: páginas que no existen en public/: {sorted(faltan)}")
    orden = list(SEO["paginas"])
    filas = "".join(f"  <url><loc>{absoluta(u)}</loc></url>\n" for u in sorted(publicadas, key=orden.index))
    with open(os.path.join(OUT, "sitemap.xml"), "w", encoding="utf-8", newline="\n") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n'
                '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + filas + "</urlset>\n")


CACHE_IMG = os.path.join(REPO, ".cache", "imagenes")
# Referencia a una foto de uploads en HTML, CSS o JSON escapado (\/wp-content\/uploads\/...)
REF_IMG = re.compile(r"((?:\\?/)wp-content(?:\\?/)uploads(?:\\?/)[^\"'\s(),]+?)\.(jpe?g|png)(?=[\"'\s(),?#]|&quot;|$)",
                     re.I)
LADO_MAX_FONDO = 1920   # fotos sin srcset (fondos de CSS, zoom y galería): lado mayor
CALIDAD_WEBP = 80


def a_webp(origen: str, lado_max: int | None) -> str | None:
    """Convierte a WebP con caché por contenido. Devuelve la ruta en caché o None si no conviene."""
    from PIL import Image  # solo para el build; verify.py y CI no lo necesitan
    with open(origen, "rb") as f:
        datos = f.read()
    clave = h(datos + f"|{lado_max}|{CALIDAD_WEBP}|1".encode())
    destino = os.path.join(CACHE_IMG, clave + ".webp")
    if not os.path.exists(destino):
        os.makedirs(CACHE_IMG, exist_ok=True)
        try:
            im = Image.open(origen); im.load()
        except (OSError, SyntaxError):
            return None  # archivo dañado en el origen: se deja tal cual
        with im:
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGBA" if "transparency" in im.info or im.mode in ("LA", "P") else "RGB")
            if lado_max and max(im.size) > lado_max:
                im.thumbnail((lado_max, lado_max), Image.LANCZOS)
            im.save(destino + ".tmp", "WEBP", quality=CALIDAD_WEBP, method=6)
        os.replace(destino + ".tmp", destino)
    return destino if os.path.getsize(destino) < len(datos) else None


def optimizar_imagenes():
    """Etapa 2: fotos de uploads referenciadas → WebP y referencias reescritas en HTML y CSS.

    Los originales se siguen publicando (URL ya indexadas). og:image queda en JPG/PNG por
    compatibilidad con las vistas previas de redes y mensajería.
    """
    textos = []
    for dp, _, files in os.walk(OUT):
        for fn in files:
            if fn.endswith((".html", ".css")):
                textos.append(os.path.join(dp, fn))
    refs, en_srcset = set(), set()
    for p in textos:
        with open(p, encoding="utf-8", errors="replace") as f:
            t = f.read()
        for m in REF_IMG.finditer(t):
            refs.add((m.group(1).replace("\\/", "/"), m.group(2)))
        for ss in re.findall(r'srcset="([^"]*)"', t):
            en_srcset.update(s.strip().split(" ")[0] for s in ss.split(","))
    nuevos = {}
    for base, ext in sorted(refs):
        if os.path.basename(base).startswith(("cropped-fav", "fav")):
            continue  # iconos: Safari no admite favicons WebP
        origen = os.path.join(OUT, base.lstrip("/") + "." + ext)
        if not os.path.isfile(origen):
            continue
        url_orig = f"{base}.{ext}"
        cache = a_webp(origen, None if url_orig in en_srcset else LADO_MAX_FONDO)
        if not cache:
            continue
        webp = f"{base}.webp" if not os.path.exists(os.path.join(OUT, base.lstrip("/") + ".webp")) \
            else f"{base}-{ext}.webp"
        shutil.copy2(cache, os.path.join(OUT, webp.lstrip("/")))
        nuevos[(base, ext.lower())] = webp
        stats["webp"] = stats.get("webp", 0) + 1
        stats["bytes_antes"] = stats.get("bytes_antes", 0) + os.path.getsize(origen)
        stats["bytes_despues"] = stats.get("bytes_despues", 0) + os.path.getsize(cache)

    def cambiar(m):
        base = m.group(1).replace("\\/", "/")
        webp = nuevos.get((base, m.group(2).lower()))
        if not webp:
            return m.group(0)
        return webp.replace("/", "\\/") if "\\/" in m.group(1) else webp

    og = re.compile(r'<meta content="[^"]*"\s+property="og:image"\s*/?>')
    for p in textos:
        with open(p, encoding="utf-8", errors="replace") as f:
            t = f.read()
        guardados = og.findall(t)
        nuevo = REF_IMG.sub(cambiar, t)
        for viejo, actual in zip(guardados, og.findall(nuevo)):
            nuevo = nuevo.replace(actual, viejo, 1)
        if nuevo != t:
            with open(p, "w", encoding="utf-8", newline="\n") as f:
                f.write(nuevo)


def publicar_mantenedor():
    """Etapa 4: interfaz del mantenedor (config/admin/ → public/admin/). Los datos los entrega /api/admin/*,
    protegida por Cloudflare Access; estos archivos no contienen datos."""
    destino = os.path.join(OUT, "admin")
    if os.path.isdir(destino):
        shutil.rmtree(destino)
    shutil.copytree(os.path.join(REPO, "config", "admin"), destino)


if __name__ == "__main__":
    copy_tree()
    crear_paginas()
    write_config_files()
    seo_pass()
    optimizar_imagenes()
    import diseno  # etapa 3: diseño nuevo (vista previa en /nuevo/ hasta que el cliente lo apruebe)
    diseno.generar()
    publicar_mantenedor()
    print(f"public/ generado: {stats['pages']} páginas, {stats['scripts']} scripts y "
          f"{stats['styles']} estilos externalizados, {stats['removed']} elementos eliminados, "
          f"{stats['textos']} textos corregidos, {stats.get('seo', 0)} páginas con SEO, {stats.get('alt', 0)} textos alternativos, "
          f"{stats.get('webp', 0)} fotos a WebP (de {stats.get('bytes_antes', 0) / 1048576:.1f} a "
          f"{stats.get('bytes_despues', 0) / 1048576:.1f} MB)")
