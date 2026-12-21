# Línea base SEO de corvimet.cl (antes del cambio)

Medición del 2026-12-21, antes de publicar el sitio nuevo. Es el punto de comparación para el seguimiento de 8 semanas posterior a la publicación (RM-01 a RM-08, [03-google-correo-migracion.md](03-google-correo-migracion.md)).

> **Limitación:** no hay acceso a Search Console. Nadie lo ha configurado y la propiedad de dominio se verifica por DNS, que depende de los accesos de NIC Chile y cPanelHost. Por eso esta línea base mide lo que se ve desde fuera: el estado técnico del sitio y la presencia en buscadores. Los clics, impresiones y posiciones reales de Google se miden en cuanto haya acceso. Search Console conserva 16 meses de historia, así que la línea base de Google se puede reconstruir después, siempre que la propiedad se verifique **antes** de cambiar el DNS.

## 1. Estado técnico del sitio actual (WordPress)

| Punto | Resultado |
|---|---|
| `robots.txt` | Permite todo salvo `/wp-admin/`; declara `https://corvimet.cl/wp-sitemap.xml` |
| Sitemap | `wp-sitemap.xml` con 7 sitemaps y 54 URL, incluidas 18 plantillas de Elementor (`/?elementor_library=…`) y el usuario `admin` (`wp-sitemap-users-1.xml`) |
| `noindex` | Ninguna página de producto ni categoría lo tiene |
| Títulos | Genéricos y en mayúsculas: "BETONERA 150L BENCINERA – Corvimet", "Products – Corvimet" en la tienda |
| Meta descripción, canonical, Open Graph, JSON-LD | No tiene |
| Etiquetas de Google | No tiene Analytics, Ads, Tag Manager ni verificación de Search Console |
| Velocidad en el celular (2026-12-12; 4G lenta y CPU ×4) | Portada: LCP 8,3 s, 1,5 MB en 108 peticiones. Sitio nuevo: LCP 1,5 s, 138 KB en 9 peticiones |

### URL públicas y su destino en el sitio nuevo

Comprobado el 2026-12-21 contra `https://prueba.corvimet.workers.dev`:
- Las 54 URL del sitemap de WordPress terminan en una página que existe, directamente o con una redirección 301 (`config/_redirects`).
- `/finalizar-compra/` era la única que daba 404; desde esta fecha redirige a `/tienda/`.
- Los sitemaps parciales `/wp-sitemap-*.xml` redirigen a `/sitemap.xml`.

| Grupo | URL | Destino |
|---|---|---|
| Portada, tienda, 3 categorías | 5 | Misma URL |
| Productos | 18 | Misma URL; `/producto/wea/` → `/producto/betonera-130l-electrica/` |
| Páginas de plantilla en inglés (`/about/`, `/services/`, `/reviews/`, …) | 8 | 301 a la portada o a `/#contacto` |
| Carrito, cuenta, checkout, `/store/` | 4 | 301 a `/tienda/` o a la portada |
| `/category/uncategorized/`, `/author/admin/` | 2 | 301 a la portada |
| Plantillas de Elementor (`/?elementor_library=…`) | 17 | Portada (con canonical a `/`) |

URL nuevas que no existen en el sitio actual: `/producto/betonera-130l-electrica/` (reemplaza a `/producto/wea/`) y `/politica-de-entrega/`.

## 2. Presencia en buscadores

Búsqueda web del 2026-12-21. El buscador usado no es Google Chile, así que es una referencia y no reemplaza a Search Console.

| Consulta | ¿Aparece corvimet.cl? | Qué aparece |
|---|---|---|
| `site:corvimet.cl` | No (0 páginas indexadas en ese buscador) | Resultados sin relación |
| corvimet betoneras Maipú | No | Fichas de Corvimet en Sodimac |
| betonera eléctrica 150 litros precio Chile | No | Corvimet BVD-150E en Easy y Sodimac (unos $799.990), Lemaco y Emaquip |
| hormigonera 400 litros bencinera Chile fabricante | No | Corvimet HVL-400B/HVL-400E en Easy y Sodimac |
| trompo betonera fabricante Santiago Chile | No | Falabella, Sodimac y Easy (Bauker, Lemaco, Corvimet, Deper) |
| molde poste hormigón y mesa vibradora Chile | No | Avisos en Yapo y Mercado Libre |

**Lectura:**
- La marca Corvimet ya es conocida por las fichas de Sodimac y Easy (modelos BVD-130E, BVD-150E, BVD-150B, HVL-400E, HVL-400B y TV250).
- El sitio propio casi no aparece en buscadores. El riesgo de perder posicionamiento con el cambio es bajo, y el potencial de ganar está en los títulos, descripciones y datos estructurados que ya trae el sitio nuevo.
- Las fichas de Sodimac y Easy incluyen potencia, capacidad de mezcla y origen de algunos modelos. Sirven para revisar las fichas técnicas que entregue el cliente (la de Easy de la HVL-400B indica 265 L de mezcla en un tambor de 400 L).

## 3. Qué falta medir (al tener acceso)

1. Verificar la propiedad de dominio en Search Console por DNS TXT, **antes** de cambiar los NS.
2. Exportar los 16 meses de rendimiento: consultas, páginas, clics, impresiones, CTR y posición. También la cobertura del índice y los 404.
3. Repetir las consultas de la §2 en Google Chile (incógnito, ubicación Santiago) y registrar la posición.
4. Tras la publicación: enviar `https://corvimet.cl/sitemap.xml` y comparar cada semana durante 8 semanas.
