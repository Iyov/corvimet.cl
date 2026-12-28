# MEMORY.md: memoria del proyecto

Registro de decisiones, estado y aprendizajes. Las entradas nuevas van arriba.

## Estado actual (2026-12-28)
- Etapa 4: base, fotos en R2 (PR #30) y crear o renombrar productos (PR #31) publicados el 2026-12-22. R2 activado por el usuario en el panel ese día. Aplicación de Access "Mantenedor" creada el 2026-12-22 (solo `/admin` y `/api/admin`, en prueba y previews); AUD en `wrangler.jsonc`.
- Etapa 3: diseño nuevo **aprobado** por Patricio (WhatsApp, 2026-12-13) y publicado en la raíz de prueba; las páginas de WordPress ya no se publican. El cliente confirmó que entregará las fichas técnicas, fotos, IVA, uso de las unidades motrices y motores del trompo Eco y la placa (datos aún no recibidos). Accesos de NIC Chile y cPanelHost pedidos por correo al encargado el 2026-12-21 (autorizado por Patricio); a la espera de respuesta. Casillas @corvimet.cl en uso: cperalta@, contacto@ y fcortes@ (hay que mantenerlas al migrar el DNS).
- Etapa 1 terminada (PR #5 a #10). Etapa 2 publicada en https://prueba.corvimet.workers.dev salvo lo que depende del cliente (PR #12 a #17): cotizar por WhatsApp, SEO on-page, WebP y formulario simulado. Informe N.º 3 y planilla de fichas técnicas listos para enviar; a la espera de las fichas, IVA, unidades motrices, accesos NIC Chile/cPanelHost y aprobación de Workers Paid.
- `main` protegida con un ruleset (PR obligatorio y check `verify`); cada PR se aprueba en cuanto pasan los checks.

## Pendientes por prioridad (2026-12-28)
**Meta acordada con Patricio (2026-12-27): publicar en corvimet.cl la primera semana de enero de 2027.**

**Se puede avanzar ahora**
1. Etapa 5: cargar las claves del **sandbox** de Flow (las ingresa el usuario) y hacer una compra pagada, una rechazada y una confirmación repetida contra Flow. El código ya está.

**Espera al cliente o al encargado de los accesos**
1. Accesos de NIC Chile y cPanelHost (pedidos el 2026-12-21, recordatorio enviado el 2026-12-28 con las preguntas de vencimientos, casillas y administrador de la cuenta de Flow; para cPanelHost basta con la configuración actual del correo): bloquean el DNS, Search Console, el correo real y la publicación.
2. Claves de Flow (las ingresa el titular), reglas de despacho y forma de emitir la boleta o factura: bloquean la venta real.
3. Si los precios incluyen IVA.
4. Workers Paid (USD 5/mes): bloquea el correo real del formulario y de los pedidos.
5. Fichas técnicas y fotos, uso de las unidades motrices, y motores del trompo Eco y la placa.
6. Correos de los administradores del mantenedor (se agregan a la política de Access).
7. Garantía, fotos de obras, y enlaces de Facebook e Instagram.

**Al publicar:** seguir [docs/07-cambio-de-dominio.md](docs/07-cambio-de-dominio.md). Cambio A (DNS, lunes 4 de enero) y cambio B (sitio, jueves 7), separados.
- **Con fecha:** el certificado comodín del correo vence el 2027-02-20 y no se renovaría solo tras mover el DNS; resolverlo con cPanelHost antes del 21 de enero.
- Después: Google (GA4, Ads, Business) y seguimiento SEO de 8 semanas.

## Plan de trabajo (desde 2026-11-28)
Propuesta **aprobada** por Patricio y Giselle el 2026-11-28. Se avanza una tarea a la vez y se informa al cliente al cerrar cada una (informes en `entregables/`, DOCX + PDF de una página, simples).
- [x] Informe de avance N.º 1 (`entregables/Corvimet.cl-Informe-Avance-01-FB`)
- [x] Informe de avance N.º 2: etapa 1 terminada, con antes y después (`entregables/Corvimet.cl-Informe-Avance-02-FB`; actualizado con los plazos de entrega)
- [x] Informe de avance N.º 3: etapa 2 en curso, con el pedido al cliente (`entregables/Corvimet.cl-Informe-Avance-03-FB`) y la planilla `entregables/Corvimet.cl-Fichas-Tecnicas-FB.xlsx` (2026-12-07)
- [x] Informe de avance N.º 4: propuesta de diseño de la etapa 3 en `/nuevo/`, con capturas en el celular y lo que falta del cliente (`entregables/Corvimet.cl-Informe-Avance-04-FB` y el borrador del correo `Corvimet.cl-Correo-Avance-04-FB.md`, 2026-12-12)
- [x] Informe de avance N.º 5: mantenedor de la etapa 4 en línea, con lo que se necesita del cliente (correos de administradores, fichas y fotos, reglas de despacho), y la **Guía del mantenedor** de 4 páginas con capturas del celular (`entregables/Corvimet.cl-Informe-Avance-05-FB` y `entregables/Corvimet.cl-Guia-Mantenedor-FB`, 2026-12-22; enviado al cliente ese día con el correo `Corvimet.cl-Correo-Avance-05-FB.md`). A la espera de los correos de los administradores, las fichas y fotos y las reglas de despacho
- [x] Informe de avance N.º 6: carrito, compra y pedidos de la etapa 5, con lo que falta para publicar en enero, y la Guía del mantenedor con el paso "Ver y despachar pedidos" (`entregables/Corvimet.cl-Informe-Avance-06-FB` y `entregables/Corvimet.cl-Guia-Mantenedor-FB`, 2026-12-28; ambos PDF enviados ese día)
- [x] Cuenta de Cloudflare a nombre de Corvimet creada el 2026-11-28 (D14; correo del negocio fuera del repo); `wrangler login` hecho
- [x] Subdominio `corvimet.workers.dev`; worker renombrado a `prueba` → `https://prueba.corvimet.workers.dev` (pública, con noindex); Zero Trust Free (equipo `plain-brook-8d73`); Access del worker **desactivado** a pedido del usuario: principal y previews (`<rama>-prueba.corvimet.workers.dev`) públicas con noindex; Workers Builds conectado a `Iyov/corvimet.cl` (`main`, sin build, `npx wrangler deploy`, previews activadas; app de GitHub instalada solo en este repo)
- [ ] **En la publicación:** proteger `/admin*` con su propia app de Access; evaluar renombrar el worker (hoy `prueba`) antes de asignarle corvimet.cl
- [x] Etapa 1: correcciones (publicada en prueba el 2026-11-28; texto de la política de entrega aprobado por el cliente, con plazos de entrega: Santiago 1 día hábil, regiones por transportista)
  - [x] Textos en inglés, tildes, páginas de plantilla y `/mi-cuenta/` eliminadas con 301, `/producto/wea/` → `/producto/betonera-130l-electrica/`, menú Tienda → `/tienda/`, sin selector de orden (no funciona sin backend). Todo en `config/contenido.json` + `config/_redirects`
  - [x] Popup de política de entrega → página `/politica-de-entrega/` (texto aprobado: fabricación de 3 a 5 días hábiles; entrega en Santiago en 1 día hábil y a regiones por transportista), enlazada desde el pie y la cabecera de la portada; popup de suscripción eliminado
  - [x] Aviso de cookies compacto (`config/corvimet.css`, ~15 % del alto en móvil) y sin choque con WhatsApp
  - [x] Correo único `corvimet.trompos@gmail.com` (web y security.txt) y WhatsApp `+56 9 4105 8461` (los teléfonos de llamada no cambian)
  - [x] Mapa con la dirección real (Cam. Los Talaveras 46, Maipú) y bloque de dirección, teléfono/WhatsApp y horario (L–J 8:30–17:00, V 8:30–15:00) en Contacto
- [ ] **En curso:** Etapa 2: fichas técnicas, fotos, "Cotizar por WhatsApp", formulario con Turnstile, SEO on-page
  - [x] "Cotizar por WhatsApp" en las 18 fichas (2026-12-06): enlace `wa.me` con producto, precio, cantidad y URL; funciona sin JS (cantidad 1) y `/assets/corvimet-cotizar.js` actualiza la cantidad. Config en `contenido.json` → `cotizar`
  - [x] SEO on-page (2026-12-06): `config/seo.json` + `seo_pass()` en `harden.py`: título, descripción, canonical y Open Graph absolutos con `https://corvimet.cl`, JSON-LD (`Product`, `BreadcrumbList`, `LocalBusiness` + `WebSite` en la portada), H1 oculto en la portada, 131 `alt`, `sitemap.xml` (25 URL, en robots.txt) y 301 de `/wp-sitemap.xml`. `/politica-de-entrega/` ya no hereda el `noindex` del carrito. Prueba de resultados enriquecidos pasada (2026-12-13): ficha con Product (fragmentos de productos y fichas de comerciantes) y BreadcrumbList válidos; portada con LocalBusiness y Organization válidos (`priceRange` calculado desde `config/catalogo.json`). Avisos opcionales que esperan al cliente: `review`/`aggregateRating` (no hay reseñas reales; no se inventan), `shippingDetails` (costos de despacho) y `hasMerchantReturnPolicy` (devoluciones). El "no se pudo rastrear" es por el `noindex` intencional de workers.dev. Las descripciones son provisionales hasta las fichas del cliente
  - [x] Fotos a WebP (2026-12-06): `optimizar_imagenes()` en `harden.py` (Pillow, calidad 80, caché en `.cache/imagenes/`). 206 fotos: 18,5 → 5,7 MB. Las que están en `srcset` mantienen su tamaño; fondos, zoom y galería a 1920 px como máximo. Imágenes de la portada: 3,4 → 0,6 MB; fichas: 0,26–0,64 → 0,07–0,22 MB
  - [x] Formulario con Turnstile, envío **simulado** (2026-12-06): Worker `src/` con `/api/contact` (Origin, 16 KB, rate limit 5/min por IP, campo trampa, Turnstile, aviso + confirmación). `EMAIL_MODE: "simulado"`; el sitio avisa que es de prueba. Turnstile con claves de prueba públicas (secreto `TURNSTILE_SECRET` de prueba cargado en producción, en la base de previews y en la preview de la rama, 2026-12-07). 24 pruebas con `@cloudflare/vitest-plugin`
  - [ ] Correo real: `corvimet.cl` en Cloudflare DNS → Email Service → binding `EMAIL` + `EMAIL_MODE: "real"`; Workers Paid (USD 5/mes, **pendiente de aprobación del cliente**); widget real de Turnstile (hostnames `corvimet.cl` y `prueba.corvimet.workers.dev`)
  - [ ] Fichas técnicas y fotos nuevas (**pendiente del cliente**)
- [ ] **En curso:** Etapa 3: diseño nuevo móvil primero
  - [x] Propuesta publicada en `/nuevo/` (2026-12-12): `tools/diseno.py` genera 24 páginas desde `config/catalogo.json` con `config/diseno/corvimet.css` y `corvimet.js`; `harden.py` lo llama al final. Portada: 2 scripts y 1 CSS (antes 49 y 38), sin tipografías descargadas, sin aviso de cookies (no hay cookies propias ni de terceros) y sin el iframe de Maps (botón "Cómo llegar"). Filtros de motor y capacidad: un modelo en 2 toques; buscador sin servidor ("400L", "bencinera")
  - [x] Auditoría de velocidad en el celular (2026-12-12; CDP con 4G lenta y CPU ×4, mediana de 3, en la URL de la rama): portada nueva LCP 1,5 s, FCP 1,4 s, CLS 0, TBT 0, 138 KB en 9 peticiones (actual: LCP 8,3 s, 1,5 MB en 108); tienda LCP 0,9 s; ficha LCP 1,0 s. Contrastes WCAG AA en todos los colores del diseño
  - [x] Aprobado por Patricio (2026-12-13). `PREFIJO = ""`, `VISTA_PREVIA = False`: 24 páginas en las mismas URL con su propio canonical, Open Graph y JSON-LD (`Product`, `BreadcrumbList`, `LocalBusiness` + `WebSite`), `sitemap.xml` (24 URL) y 404 nueva desde `diseno.py`. Sin `[Por confirmar…]` en lo publicado (garantía, obras y ficha técnica se ocultan hasta tener los datos). 301: `/nuevo/*` → raíz, `/carrito/` y `/tienda/page/*` → `/tienda/`
  - [ ] Pendientes del cliente para completar el diseño: garantía, fotos de obras y clientes, fichas técnicas, enlaces de Facebook e Instagram
  - [x] Código de WordPress retirado y CSP endurecida (2026-12-20): `podar_recursos()` en `diseno.py` quita `wp-includes`, `wp-admin`, `_ext`, `assets/inline`, plugins, tema, CSS de Elementor/Astra y `/assets/*` sin uso (313 archivos; `public/` de 40 a 28 MB). Quedan todas las fotos de `/wp-content/uploads/`. CSP sin `style-src-attr 'unsafe-inline'`, sin Maps y con Trusted Types obligatorio (SSD D4–D6); `verify.py` exige Trusted Types y rechaza cualquier `'unsafe-inline'`
- [ ] **En curso:** Etapa 4: mantenedor (Worker + D1 + R2 + Access)
  - [x] Base (2026-12-21): D1 `corvimet` y `corvimet-preview` (migraciones 0001 esquema + 0002 carga inicial de los 18 productos, aplicadas en ambas); `src/precio.ts` (precio vigente único, ofertas en hora de Chile guardadas en UTC); `src/access.ts` (JWT de Access, falla cerrado sin `ACCESS_AUD`); API `/api/admin/{yo,productos,productos/:slug,historial}` con auditoría por campo; `src/vivo.ts` (HTMLRewriter con precio, oferta, agotado, visible, descripción, ficha técnica, WhatsApp y JSON-LD; si D1 falla sirve el estático); panel `/admin` (`config/admin/`). 64 pruebas
  - [x] Aplicación de Access "Mantenedor" (2026-12-22): `/admin` y `/api/admin` en `prueba.corvimet.workers.dev` y `*-prueba.corvimet.workers.dev`; política Allow para el desarrollador y `corvimet.trompos@gmail.com` (decisión del usuario; se agregan los que pida el cliente); sesión de 24 h; AUD en `vars` y `previews.vars`. Ingreso con One-time PIN por correo (proveedor agregado el 2026-12-22; antes solo había "Cloudflare"). Probado en línea: lista de 18 productos y guardado sin cambios con JWT y `Origin`
  - [x] Fotos en R2 (2026-12-21, PR #30, unido el 2026-12-22): migración 0003 (aplicada en preview y producción), `src/fotos.ts` (subida, alt, principal, orden, borrado y `/media/*`), variantes 480/768/1200/1600 hechas en el navegador, foto principal en tarjetas, ficha, `og:image` y JSON-LD. 71 pruebas. Buckets `corvimet-media` y `corvimet-media-preview` creados el 2026-12-22, tras activar R2 en el panel
  - [x] Crear productos y cambiar nombre, dirección, categoría y demás datos (2026-12-21, PR #31): fichas desde `public/_plantillas/` (generadas por `diseno.py`) llenadas por `src/plantillas.ts`; tarjetas y conteos rearmados; `sitemap.xml` desde D1; 301 de slugs antiguos con cadenas acortadas. Producto nuevo nace oculto. 84 pruebas
  - [ ] Siguiente: configuración de despacho (espera las reglas del cliente); pedidos llegan con la etapa 5
- [ ] **En curso:** Etapa 5: tienda con Flow
  - [x] Carrito, pago, resultado y pedidos (2026-12-28): migración 0004, `src/{flow,rut,pedidos,tienda,solicitud}.ts`, `/carrito/` (5 campos y pago en una página), `/pedido/resultado/` y pestaña Pedidos del mantenedor. 107 pruebas; compra completa en Canary contra un Flow simulado en local. Botón "Consultar en Flow" para recuperar pagos cuyo aviso se perdió
  - [ ] Claves sandbox y compra contra Flow; reglas de despacho (hoy "a coordinar", sin cobro); boleta o factura; correo real
- [ ] Publicación: Google, DNS/NIC Chile, correo, seguimiento SEO 8 semanas
  - [x] Línea base SEO externa (2026-12-21, [docs/06-linea-base-seo.md](docs/06-linea-base-seo.md)): las 54 URL del sitemap de WordPress terminan en una página del sitio nuevo (se agregaron 301 de `/finalizar-compra/` y `/wp-sitemap-*`); corvimet.cl casi no aparece en buscadores; la marca se ve por Sodimac y Easy. **Falta:** verificar Search Console por DNS antes de cambiar los NS y exportar sus 16 meses

## Estado al 2026-11-18 (histórico)
- Mirror completo: 86 URLs recorridas, 37 páginas únicas y unos 610 recursos. Faltan 3 que también fallan en el origen (`wp-comments-post.php` 403, `particles.min.js` 404, `shade.png` 404).
- `public/`: 620 scripts y 448 estilos en línea extraídos (deduplicados en unos 90 archivos), 613 elementos de WordPress eliminados.
- `verify.py`: 0 errores. Chrome Canary 160: 0 violaciones de CSP y 0 errores JS en 8 páginas.
- Repo público: https://github.com/Iyov/corvimet.cl (CI `verify` en verde, Dependabot, secret scanning y push protection activos).
- Encargo autorizado por los dueños de Corvimet. Propuesta (entregable privado, fuera del repo) en **5 etapas + publicación**: correcciones → fichas y cotización → diseño nuevo → mantenedor → tienda con Flow → publicación (Google, dominio y correo). La venta online es **obligatoria**.
- Documentación v2: SSD 2.0, `docs/04-producto-y-mejoras.md` (visión y criterios de aceptación) y `docs/05-despliegue-y-entornos.md` (entornos, secretos y paso a producción).
- **Pendiente del cliente:** ~~aprobación de la propuesta~~ (aprobada 2026-11-28); uso del correo @corvimet.cl; reglas de despacho; forma de emitir la boleta o factura; correos de los administradores; titular de la cuenta de Cloudflare (D14); accesos de Flow, Google, NIC Chile y cPanelHost.
- **Siguiente técnico:** crear la cuenta de Cloudflare, conectar Workers Builds (preview), y luego la etapa 1.
- Hallazgos móviles: el popup "Política de entrega" cubre toda la pantalla, el banner de cookies ocupa media pantalla y el botón de WhatsApp tapa "Ajustes de Cookies" (`MOBILE=1 node tools/check-browser.mjs …`).

## Tienda actual (observada el 2026-11-18)
- WooCommerce con Flow (`flowpaymentfl`, tarjetas de débito y crédito) como único medio de pago; sin envío configurado; checkout sin RUT.

## Infraestructura actual (DNS consultado el 2026-11-18)
- Dominio corvimet.cl registrado en NIC Chile (titular: el cliente). NS: `ns1/ns2.cpanelhost.cl`. A: `190.107.177.34`.
- **Correo en el mismo hosting** (MX `mail.corvimet.cl`; SPF `+a +mx +ip4:190.107.177.34 +ip4:200.63.100.99 include:_spf.cpanelhost.cl`). Al migrar el DNS hay que replicar MX, SPF y DKIM, y no dar de baja cPanelHost hasta definir dónde queda el correo.
- Sin etiquetas de Google (Analytics, Ads, GTM) en el sitio ni verificación `google-site-verification` en DNS o HTML.

## SEO y migración (requisito del cliente)
- No perder posicionamiento: mismas URL (la copia ya las conserva), redirecciones 301 para las páginas eliminadas (`_redirects` de Workers), sitemap con el dominio final, línea base de Search Console antes del cambio y monitoreo por 8 semanas.
- Search Console: propiedad de dominio verificada por DNS TXT, que se replica en el DNS nuevo.
- Google Ads: medir conversiones (clic en WhatsApp, `tel:`, formulario) con Consent Mode v2. **Requiere ampliar la CSP** solo con los dominios de Google necesarios (googletagmanager.com, google-analytics.com, googleadservices.com, doubleclick.net); documentarlo en SSD §4.2 y §6.

## Decisiones
| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-12-28 | Publicación en dos cambios: primero el DNS con el sitio antiguo funcionando, y después el sitio con una ruta `corvimet.cl/*` (no Custom Domain al inicio) | El sitio se puede devolver en minutos sin depender del DNS, y Access, certificado y Email Service se prueban antes de publicar |
| 2026-12-28 | Las 301 de `/producto/*` viven en D1 (migración 0005 con `/producto/wea/`) | El Worker atiende esas rutas y `_redirects` no se aplicaba: la dirección antigua daba 404 desde la etapa 4 |
| 2026-12-28 | Un pago también se puede confirmar con "Consultar en Flow" desde el mantenedor (aprobado por el usuario), con la misma función que usa `urlConfirmation`; amplía RT-02 | Flow no documenta reintentos: sin esto, un aviso perdido dejaba pendiente un pedido pagado |
| 2026-12-28 | Sin claves de Flow, el carrito funciona y ofrece WhatsApp en vez del pago; con `FLOW_API_BASE` distinta de `www.flow.cl` el sitio avisa "Tienda de prueba" | Publicar la tienda en el sitio de prueba sin esperar las claves y sin que nadie crea que compró |
| 2026-12-28 | El navegador manda `total_visto` solo para detectar cambios (409 con el carrito nuevo); el cobro sale siempre de D1 | RT-04 y RT-09 a la vez: nunca se cobra un total distinto del que vio el comprador |
| 2026-12-28 | El mantenedor no puede marcar como pagado un pedido que Flow no confirmó | Evitar despachos de pedidos sin pagar |
| 2026-12-21 | Con D1 disponible, **todas** las fichas se arman desde una plantilla que genera `diseno.py` (no solo las nuevas), y los listados rearman sus tarjetas; el estático queda como respaldo. Una prueba exige igualdad exacta con el estático para la carga inicial | Un solo camino para productos nuevos, renombrados y existentes; el diseño sigue viviendo en `diseno.py` sin duplicarse en TypeScript |
| 2026-12-21 | Un producto nuevo nace oculto; cambiar la dirección guarda una 301 y reescribe las que apuntaban a la antigua (sin cadenas ni ciclos); si se crea un producto en una dirección que redirigía, la redirección se borra | Subir fotos y revisar antes de publicar; no perder SEO al renombrar |
| 2026-12-21 | Las variantes de las fotos (480, 768, 1200 y 1600 px, WebP 0,82 o JPEG 0,85) se generan en el navegador del administrador con `createImageBitmap` + canvas; el servidor solo valida bytes, tamaño y ancho. Recodificar borra el EXIF | Workers no tiene un redimensionador gratis (Images es de pago) y así no se publica la ubicación GPS de las fotos tomadas con el celular |
| 2026-12-21 | Fotos en R2 con clave `productos/<slug>/<huella>-<ancho>.<ext>` e inmutables por 1 año; `/media/*` solo acepta claves con ese formato. Al borrar: primero D1, luego R2 | La huella permite caché eterna sin invalidar; si falla R2 queda un archivo huérfano, nunca una foto rota |
| 2026-12-21 | D1 es la fuente de verdad de precio, oferta, visible, agotado, descripción y ficha técnica; el HTML estático (desde `config/catalogo.json`) es el respaldo si D1 falla. Las páginas con precio pasan por el Worker (`run_worker_first`) con `Cache-Control: no-cache` | Los cambios del mantenedor se ven al guardar, sin redesplegar (D10) |
| 2026-12-21 | Ofertas guardadas en UTC y editadas en hora de Chile; una oferta "hasta" las 00:00 se muestra como terminada el día anterior | Evitar errores con el horario de verano y mostrar el último día real |
| 2026-12-21 | Acceso local al mantenedor solo con `ADMIN_DEV_EMAIL` en `.dev.vars` **y** host `localhost`; `verify.py` lo prohíbe en `wrangler.jsonc` | Probar el panel sin Access sin abrir una puerta en producción |
| 2026-12-20 | Trusted Types obligatorio con una sola política (`corvimet`, solo la URL de Turnstile) y sin `style-src-attr 'unsafe-inline'` (reemplaza "Sin COEP ni Trusted Types" del 2026-11-18; COEP sigue fuera) | El diseño nuevo no usa jQuery, Elementor, `innerHTML` ni `style=""`; probado en Canary con Turnstile y el envío del formulario |
| 2026-12-20 | Al retirar WordPress se mantienen **todas** las fotos de `/wp-content/uploads/`, también las que ya no se usan | No romper URL indexadas en Google Imágenes ni los `og:image` |
| 2026-12-13 | Al publicar el diseño nuevo, `diseno.py` genera el SEO (antes `seo_pass` sobre el HTML de WordPress) y el sitemap; si queda alguna página de WordPress sin reemplazo, el build falla. Lo no confirmado por el cliente se oculta (no se publica `[Por confirmar…]`) | Las páginas nuevas reemplazan a las de WordPress en las mismas URL sin perder el SEO; nunca publicar datos sin confirmar |
| 2026-12-12 | CSS y JS del diseño con la huella del contenido en el nombre (`corvimet.<huella>.css`) y `/assets/diseno/*` inmutable por 1 año. Foto de portada con `<picture>` solo como dirección de arte (recorte 2:1 en el celular, vertical en el escritorio); sigue siendo solo WebP | En el celular se descargaban 110 KB de una foto vertical mostrada recortada; el CSS y el JS se revalidaban en cada visita |
| 2026-12-12 | Etapa 3 con HTML propio generado desde datos (`config/catalogo.json` → `tools/diseno.py`), no un retoque del HTML de Elementor. Vista previa en `/nuevo/` hasta la aprobación | Cumplir "menos JS y tipografías" y dejar el catálogo listo para pasar a D1 en la etapa 4; el cliente compara sin riesgo para el sitio actual |
| 2026-12-12 | Diseño nuevo: fuentes del sistema; barra inferior fija en el celular (WhatsApp/Cotizar y Llamar); menú móvil con `<details>` (funciona sin JS); sin carrito hasta la etapa 5; lo no confirmado por el cliente se muestra como `[Por confirmar…]` en la vista previa, nunca inventado | Velocidad en el celular, conversión por WhatsApp y no publicar datos sin confirmar |
| 2026-12-06 | Correo del formulario con **Cloudflare Email Service** (elegido por el usuario; Resend como respaldo). Requiere DNS en Cloudflare y Workers Paid para confirmar a remitentes | Todo en Cloudflare, sin API keys de terceros; la tienda necesitará lo mismo |
| 2026-12-06 | La confirmación al remitente no repite nada de lo que escribió (ni nombre ni mensaje); correos en texto plano; logs sin datos personales | Evitar que el formulario sirva para enviar texto arbitrario a terceros desde @corvimet.cl |
| 2026-12-06 | Turnstile se carga solo cuando el formulario se acerca a la pantalla (explícito, desde `/assets/corvimet-contacto.js`); CSP + `https://challenges.cloudflare.com` en `script-src` y `frame-src` | Sin recursos de terceros para quien no usa el formulario |
| 2026-12-06 | Solo WebP (sin AVIF ni `<picture>`): se reescriben las referencias en HTML y CSS. Se siguen publicando los originales JPG/PNG; `og:image` y los favicons quedan en JPG/PNG | Todos los navegadores actuales admiten WebP; no se rompen URL indexadas en Google Imágenes; vistas previas de redes y Safari (favicons) |
| 2026-12-06 | SEO en una pasada final sobre `public/` (`seo_pass`) con URL absolutas del dominio final; disponibilidad `InStock` (Google no admite `MadeToOrder`); sin `valueAddedTaxIncluded` hasta confirmar con el cliente si los precios incluyen IVA | El paso de dominio → raíz relativa no toca lo generado al final; no declarar datos sin confirmar |
| 2026-12-06 | "Cotizar por WhatsApp" como enlace `wa.me` estático (sin JS obligatorio, sin cambio de CSP); el mensaje lleva la URL con el dominio final `corvimet.cl` y se guarda codificado en `data-mensaje` para que el paso de dominio → raíz relativa no lo altere | Funciona en cualquier navegador y no amplía la CSP |
| 2026-11-28 | Ruleset "Proteger main" (id 28297894): sin force push ni borrado, PR obligatorio con 0 aprobaciones y check `verify` requerido; bypass para Admin | Workers Builds despliega desde `main`; el merge automático solo si `verify` pasa |
| 2026-11-28 | Datos del cliente: correo oficial `corvimet.trompos@gmail.com`, WhatsApp `+56 9 4105 8461`; previews sin login (Access desactivado) | Pedido del cliente vía el usuario |
| 2026-11-28 | Se elimina `/store` (plantilla con "Global Tec" y teléfono ajeno) en favor de `/tienda/` (18 productos); también `/mi-cuenta/` (login de WordPress sin backend) | Duplicado y formularios que no funcionan |
| 2026-11-28 | URL principal `prueba.corvimet.workers.dev` abierta para que el cliente revise sin login (contenido ya público); previews por rama con Access. Pedido del usuario | Revisión simple para el cliente |
| 2026-11-28 | Preview en workers.dev con Cloudflare Access y `X-Robots-Tag: noindex` para `https://:worker.:subdomain.workers.dev/*` en `_headers` | Evitar acceso público y contenido duplicado en Google antes de publicar |
| 2026-11-28 | Propuesta aprobada; inicio del desarrollo. Informes al cliente: una página, resumidos y sin términos técnicos | Pedido del usuario |
| 2026-11-18 | **Arquitectura confirmada por el usuario: opción A**, tienda y mantenedor a medida en Cloudflare (Worker + D1 + R2 + Access + Flow API). Se descartaron WooCommerce (completo o headless) y SaaS (Jumpseller o Shopify) | Máxima seguridad, sin WordPress que mantener y sin costo de hosting |
| 2026-11-18 | Venta online **obligatoria** con Flow (pasarela actual) y mantenedor de productos (precios, ofertas programadas, edición, pedidos) | Pedido del cliente; diseño en SSD §10: Worker + D1 + R2 + Access |
| 2026-11-18 | La instalación de Search Console, GA4, conversiones de Ads y Google Business es parte del servicio ofrecido | Pedido del usuario; procedimiento en docs/03 |
| 2026-11-18 | El correo se puede trasladar (cPanelHost, Workspace o Zoho); lo decide el cliente | El correo vive hoy en cPanelHost |
| 2026-11-18 | Hosting en Cloudflare Workers Static Assets | GitHub Pages no permite cabeceras; Cloudflare recomienda Workers sobre Pages |
| 2026-11-18 | Extraer JS y CSS en línea en lugar de usar hashes en la CSP | Límite de 2.000 caracteres por línea en `_headers` |
| 2026-11-18 | Verificación en navegador con Chrome Canary | Pedido del usuario: motor más reciente |
| 2026-11-18 | Excluir `/author/` | Revela el usuario `admin` del WordPress real |
| 2026-11-18 | Eliminar `wc-cart-fragments`, emojis y speculation rules | Fallan sin backend o cargan recursos de terceros |
| 2026-11-18 | Sin COEP ni Trusted Types | Rompen el iframe de Maps y jQuery/Elementor (ver SSD §4.2) |

## Aprendizajes
- `_redirects` no se aplica a las rutas de `run_worker_first`: toda 301 de esas rutas necesita una fila en `redirects` o código en el Worker.
- Sin Workers Paid, Email Service envía solo a direcciones de destino verificadas: los avisos a Corvimet saldrían, los correos a los compradores no.
- Flow espera respuesta 200 de `urlConfirmation` en menos de 15 s y no documenta reintentos ni el método de `urlReturn` (se aceptan GET y POST).
- En Access, el destino "Workers" protege el worker completo, sin rutas: para proteger solo `/admin` en workers.dev se usa un nombre de host público con "entrada personalizada" (`host/ruta`), que acepta comodines como `*-prueba.corvimet.workers.dev`.
- Al unir un PR con `--delete-branch`, GitHub **cierra** (no redirige) los PR apilados sobre esa rama: antes de unir, cambiar su base a `main` con `gh pr edit --base main`.
- El check de Workers Builds no se puede relanzar por la API de GitHub (solo lo hace la app de Cloudflare): se relanza con un push a la rama.
- `HTMLRewriter` no vuelve a procesar el HTML que se inserta con `setInnerContent`/`append`: lo que se arma en el Worker debe salir completo (por eso las tarjetas se llenan con el precio ya calculado).
- Static Assets sirve `.tpl` como `application/vnd.groove-tool-template` y `Response.text()` avisa: leer con `TextDecoder`.
- `wrangler r2 bucket create` falla con `Please enable R2 through the Cloudflare Dashboard. [code: 10042]` si R2 no se activó en el panel; un despliegue con un binding R2 a un bucket que no existe también falla.
- `wrangler d1 migrations apply` no lee las bases de `previews.d1_databases`: se usa `-c wrangler.d1-preview.jsonc`.
- Matar `wrangler dev` por el puerto deja vivo `workerd`, y el siguiente `wrangler dev` queda colgado sin responder: detener también los procesos `workerd`.
- Las pruebas de Vitest cargan `.dev.vars`: las variables que cambian el comportamiento (como `ADMIN_DEV_EMAIL`) se anulan en `vitest.config.ts`.
- Intl `es-CL` no agrupa los números de 4 cifras ("1000"): `formatoClp` agrupa a mano, igual que `diseno.py`.
- Sin MCP de DevTools y sin Lighthouse (no se permite descargar el paquete con `npx`), las métricas se miden por CDP con `Network.emulateNetworkConditions` y `Emulation.setCPUThrottlingRate` y observadores de LCP, CLS y tareas largas (script en el scratchpad, basado en `check-browser.mjs`).
- Las capturas de página completa por CDP (`captureBeyondViewport`) dejan en blanco imágenes ya cargadas; para revisar fotos, usar la captura de la pantalla visible de `check-browser.mjs`.
- La cuenta activa de `gh` en este equipo es `franciscobarrientoscaceres` (sin admin en el repo); para cambios de configuración usar `GH_TOKEN="$(gh auth token --user Iyov)"`.
- Los enlaces del menú vienen con dominio absoluto (`https://corvimet.cl/store`): `corregir_enlace()` compara sin dominio.
- `_redirects` y `_headers` viven en `config/` y `harden.py` los copia a `public/`.
- El mirror guardó `font.woff2?5.11.0` como `font_<hash>.woff2`; `harden.py` también lo publica con el nombre original.
- La corrección de tildes (`palabras`) también se aplica al JSON-LD y cambia URL (`…-eléctrica/`); por eso las migas toman la URL de la ruta.
- `@cloudflare/vitest-pool-workers` quedó deprecado: el paquete nuevo es `@cloudflare/vitest-plugin` (`cloudflareTest()` en `vitest.config.ts`).
- Workers Previews no heredan `vars` ni secretos de producción: se repiten en `previews` y el secreto va con `wrangler preview base-config secret put`.
- Turnstile: `turnstile.ready()` falla si `api.js` se cargó de forma asíncrona; con carga dinámica, renderizar en el evento `load` del script.
- Durante el mirror quedaron URLs `https:/_ext/...` (con una sola barra); `strip_domain()` las normaliza.
- Git Bash convierte `/ruta` en `C:/Program Files/Git/ruta` al pasarla a Node: usar `MSYS_NO_PATHCONV=1`.
- La extensión Claude in Chrome no llega a servidores en localhost en este equipo; para verificar se usa `check-browser.mjs` (CDP).
- El esquema de `capture_browser_scenario` de REA es estricto (requiere `step_id`, acciones `goto`/`wait_for_timeout`…); para este caso es más simple CDP directo.
