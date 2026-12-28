# Paso a paso del cambio de corvimet.cl

Cómo pasar corvimet.cl del WordPress en cPanelHost al sitio nuevo en Cloudflare, sin cortar el correo y con vuelta atrás. Meta: **primera semana de enero de 2027**. Datos del DNS consultados el 2026-12-28.

## 1. La idea: dos cambios separados

| | Cambio A: el DNS | Cambio B: el sitio |
|---|---|---|
| Qué cambia | Quién administra el dominio: de cPanelHost a Cloudflare | Qué sitio se ve en corvimet.cl |
| Qué nota el público | **Nada**: sigue el sitio antiguo y el mismo correo | El sitio nuevo |
| Cuánto demora | 24 a 48 horas | Minutos |
| Vuelta atrás | Corregir el registro en Cloudflare (minutos) o reponer los NS (hasta 48 horas) | Quitar una ruta en Cloudflare (minutos) |

Hacerlos juntos dejaría el sitio y el correo cambiando a la vez, con una vuelta atrás de hasta dos días. Además, el certificado, Access y Email Service exigen que el dominio ya esté activo en Cloudflare.

**Responsables:** *Desarrollador*; *Encargado* (quien tiene los accesos de NIC Chile y cPanelHost); *Titular de Flow*; *Corvimet* (los dueños).

## 2. Calendario propuesto

| Día | Qué | Necesita |
|---|---|---|
| Hasta el lunes 4, a mediodía | Preparación (§3) | Accesos o configuración del encargado |
| Lunes 4, tarde | Cambio A (§4) | NIC Chile |
| Miércoles 6 | Comprobar A y activar los servicios reales (§5) | Claves de Flow, plan de Cloudflare |
| Jueves 7, mañana | Cambio B (§6) | Visto bueno de Corvimet |
| Viernes 8 | Margen. No se hace ningún cambio | |

Si los accesos llegan después del lunes 4, todo se corre los mismos días. El cambio B no se hace en viernes ni en víspera de feriado.

## 3. Preparación (no cambia nada en línea)

| # | Paso | Responsable | Comprobación |
|---|---|---|---|
| 1 | Confirmar en NIC Chile el vencimiento del dominio y que se pueden editar los NS | Encargado | Vencimiento posterior a marzo de 2027 |
| 2 | Confirmar que cPanelHost queda pagado y sin cambios hasta fines de febrero de 2027 | Encargado | Fecha de vencimiento del plan |
| 3 | Exportar la zona DNS desde cPanel, o enviar la configuración del correo | Encargado | Se compara con la tabla de §7 |
| 4 | Respaldo completo del WordPress y de las casillas (cPanel → Copia de seguridad) | Encargado | El archivo se descargó y abre. Tiene datos personales: guardarlo fuera del repo |
| 5 | Comparar productos y precios de la tienda actual con el mantenedor | Desarrollador, Corvimet | 18 productos iguales, o diferencias aprobadas |
| 6 | Agregar `corvimet.cl` a Cloudflare (plan Free) e importar la zona **sin proxy** (nube gris) | Desarrollador | Todos los registros de §7, con la misma IP |
| 7 | Consultar los servidores de Cloudflare antes de usarlos (comandos en §7) | Desarrollador | Mismas respuestas que `ns1.cpanelhost.cl` |
| 8 | Crear el widget real de Turnstile con `corvimet.cl` y `corvimet.workers.dev` (cada uno incluye sus subdominios) | Desarrollador | *Sitekey* y secreto listos |
| 9 | Compra pagada, rechazada y con aviso repetido en el sandbox de Flow | Desarrollador | Estados correctos en el mantenedor |

**No seguir si** falta el paso 3 o 4, o si el paso 7 muestra una diferencia sin explicar.

## 4. Cambio A: el DNS

1. **Encargado:** en NIC Chile, anotar los NS actuales (`ns1.cpanelhost.cl`, `ns2.cpanelhost.cl`) y reemplazarlos por los dos que asigna Cloudflare. No activar DNSSEC (hoy no está activo y complicaría la vuelta atrás).
2. **Desarrollador:** esperar a que la zona aparezca **Active** en Cloudflare.
3. **No tocar la zona de cPanelHost:** durante 24 a 48 horas parte del mundo la sigue usando (los NS se guardan hasta 24 horas). Cualquier cambio de registros en ese plazo se hace en los dos lados.

**Comprobar** (al activarse y a las 24 y 48 horas):
- `https://corvimet.cl` y `https://www.corvimet.cl` muestran el sitio antiguo, y se puede agregar un producto al carrito.
- Con cada casilla (cperalta@, contacto@, fcortes@): recibir desde Gmail, y enviar a Gmail. En Gmail, "Mostrar original" indica SPF y DKIM `PASS`.
- `https://webmail.corvimet.cl` abre.

**Volver atrás:** si falla un registro, corregirlo en Cloudflare. Solo si no se encuentra la causa, reponer en NIC Chile los NS anotados.

## 5. Activar los servicios reales (el sitio público sigue siendo el antiguo)

Con la zona activa y 48 horas sin problemas:

| # | Paso | Responsable | Comprobación |
|---|---|---|---|
| 1 | Search Console: propiedad de dominio con TXT en Cloudflare. Exportar el rendimiento disponible (hasta 16 meses) | Desarrollador, con la cuenta de Corvimet | Propiedad verificada **antes** del cambio B |
| 2 | SSL/TLS en **Full (strict)** y "Always Use HTTPS" | Desarrollador | Universal SSL activo para `corvimet.cl` y `*.corvimet.cl` |
| 3 | Access: agregar `corvimet.cl/admin` y `corvimet.cl/api/admin` a la aplicación "Mantenedor" (mantiene el mismo AUD) | Desarrollador | Los cuatro destinos anteriores siguen ahí |
| 4 | Email Service → **Email Sending** → Onboard Domain. **No** activar Email Routing: reemplazaría el MX de las casillas | Desarrollador | Registros solo en `cf-bounce` y `cf-bounce._domainkey`; el MX y el SPF de la raíz no cambiaron |
| 5 | Verificar `corvimet.trompos@gmail.com` como dirección de destino. Contratar Workers Paid | Corvimet | Sin Workers Paid llegan los avisos a Corvimet, pero **no** los correos a los compradores |
| 6 | Regla de redirección: `http*://www.corvimet.cl/*` → `https://corvimet.cl/${2}`, 301, con parámetros | Desarrollador | Actúa recién cuando `www` tenga proxy (§6) |
| 7 | Dejar listo, sin unir, el PR de producción (abajo) | Desarrollador | `verify` en verde |
| 8 | Ingresar `FLOW_API_KEY` y `FLOW_SECRET_KEY` de producción con `npx wrangler secret put`, justo antes de unir el PR | Titular de Flow | Nunca por correo ni WhatsApp |
| 9 | Borrar de D1 los pedidos de prueba del sandbox, previa revisión y respaldo con `wrangler d1 export` | Desarrollador | Pestaña Pedidos vacía |
| 10 | Unir el PR y probar en `https://prueba.corvimet.workers.dev` | Desarrollador | Ver la lista de abajo |

**PR de producción** (solo `vars`, no `previews.vars`: las previews siguen con sandbox y correo simulado):
- `FLOW_API_BASE`: `https://www.flow.cl/api`.
- `EMAIL_MODE`: `real`, y binding `"send_email": [{ "name": "EMAIL" }]`.
- `contacto.sitekey` real en `config/contenido.json`, con el secreto `TURNSTILE_SECRET` real en producción **y** en las previews (comparten la *sitekey*).
- HSTS sin `includeSubDomains; preload` en `config/_headers` y `src/cabeceras.ts` hasta resolver el certificado del correo (§8). Actualizar RS-04 del SSD.

**Prueba completa antes de publicar**, en la dirección de prueba, que ya cobra de verdad:
- Formulario de contacto: llega el aviso y la confirmación.
- Compra real de bajo monto: publicar por unos minutos un producto de prueba de $1.000, pagarlo, verlo como pagado en el mantenedor, ocultarlo y pedir el reembolso en Flow.

> **Si no están las claves reales de Flow:** no poner `FLOW_API_BASE` real. El sitio se puede publicar con "Cotizar por WhatsApp" en vez del pago, pero la tienda actual sí vende en línea. Publicar así o esperar **lo deciden los dueños**.

## 6. Cambio B: el sitio

Se usa una **ruta** del Worker y no un Custom Domain: el Custom Domain obliga a borrar el registro A, y volver atrás dependería otra vez del DNS.

1. **Corvimet:** visto bueno por escrito.
2. **Desarrollador:** en WooCommerce, revisar los pedidos recientes y exportarlos.
3. En DNS, activar el proxy (nube naranja) **solo** en `corvimet.cl` y `www`. Esperar 5 minutos: debe seguir el sitio antiguo, sin errores. `mail`, `webmail`, `cpanel`, `ftp` y los demás quedan **siempre** en gris.
4. Worker `prueba` → Settings → Domains & Routes → Add → **Route** `corvimet.cl/*`. Desde ese momento se ve el sitio nuevo.

**Comprobar en los primeros 30 minutos:**

| Qué | Resultado esperado |
|---|---|
| Portada, tienda, una ficha, carrito, en el celular y en el computador | Sitio nuevo, sin aviso de "Tienda de prueba" |
| `node tools/check-browser.mjs https://corvimet.cl / /tienda/ /carrito/` | 0 problemas |
| Las 54 direcciones antiguas | Todas terminan en 200 |
| `http://corvimet.cl`, `http://www.corvimet.cl/tienda/` y `https://www.corvimet.cl/tienda/` | Redirigen a `https://corvimet.cl`, a la misma página |
| Cabeceras de `https://corvimet.cl/` | Sin `X-Robots-Tag: noindex` |
| `https://corvimet.cl/admin` | Pide el código de Access, y permite guardar |
| Formulario y compra real de bajo monto en corvimet.cl | Llegan los correos; el pedido queda pagado |
| Correo de las tres casillas | Entra y sale |

**Volver atrás:** quitar la ruta `corvimet.cl/*`. El sitio antiguo vuelve de inmediato, porque el registro A nunca cambió. Se hace si no se puede comprar, si el sitio no abre o si falla algo que no se resuelve en 30 minutos. Los pedidos ya pagados quedan en el mantenedor y se despachan igual. El correo no depende de este paso.

**Después de comprobar:**
- Enviar `https://corvimet.cl/sitemap.xml` en Search Console e inspeccionar la portada, la tienda y 3 fichas.
- Quitar `+a` del SPF: la raíz ahora apunta a Cloudflare, y esas direcciones no envían el correo de Corvimet. La IP del servidor sigue autorizada con `ip4` y `mx`.
- A las 24 horas, dejar la ruta en `wrangler.jsonc` y desactivar la dirección de prueba (`"workers_dev": false`), que usa el mismo Worker y cobraría de verdad. Las previews de cada rama siguen disponibles.
- El Worker mantiene el nombre `prueba`: el público no lo ve, y renombrarlo ese día agrega riesgo.

## 7. Registros que deben existir en Cloudflare

| Nombre | Tipo | Valor | Proxy |
|---|---|---|---|
| `corvimet.cl` | A | `190.107.177.34` | Gris; naranja en el cambio B |
| `www` | CNAME | `corvimet.cl` | Gris; naranja en el cambio B |
| `mail`, `webmail`, `cpanel`, `ftp`, `webdisk`, `whm`, `cpcontacts`, `cpcalendars` | A | `190.107.177.34` | **Siempre gris** |
| `corvimet.cl` | MX | `0 mail.corvimet.cl` | n/a |
| `corvimet.cl` | TXT (SPF) | `v=spf1 +a +mx +ip4:190.107.177.34 +ip4:200.63.100.99 include:_spf.cpanelhost.cl ~all` | n/a |
| `_dmarc` | TXT | `v=DMARC1; p=none;` | n/a |
| `default._domainkey` | TXT (DKIM) | Copiar completo del DNS actual (dos tramos) | n/a |

No existen hoy: `AAAA`, `CAA`, `DS` (DNSSEC), `autodiscover`, `autoconfig`, `smtp`, `imap` ni `pop`. Desde fuera no se puede saber si hay otros registros: por eso se pide la zona exportada.

```powershell
# Comparar ambos servidores antes del cambio A. $cf = uno de los NS que asigna Cloudflare
$cf = "NOMBRE.ns.cloudflare.com"
foreach ($ns in "ns1.cpanelhost.cl", $cf) {
  "== $ns"
  foreach ($r in @("corvimet.cl","A"), @("corvimet.cl","MX"), @("corvimet.cl","TXT"), @("www.corvimet.cl","A"),
                 @("mail.corvimet.cl","A"), @("webmail.corvimet.cl","A"), @("_dmarc.corvimet.cl","TXT"),
                 @("default._domainkey.corvimet.cl","TXT")) {
    Resolve-DnsName $r[0] -Type $r[1] -Server $ns -DnsOnly | Format-List Name, Type, IPAddress, NameHost, NameExchange, Strings
  }
}
```

## 8. Riesgo con fecha: el certificado del correo vence el 20 de febrero de 2027

El servidor de cPanelHost usa un certificado comodín (`*.corvimet.cl`, Let's Encrypt) en el webmail y en el correo (puerto 993). Los comodines de Let's Encrypt se renuevan con un registro DNS, y tras el cambio A cPanelHost ya no controla el DNS. Si no se renueva, desde el 20 de febrero los programas de correo mostrarían un error de seguridad.

- **Antes del 21 de enero:** pedir a cPanelHost que emita certificados sin comodín para `mail.corvimet.cl` y `webmail.corvimet.cl` (se validan por HTTP; ambos siguen apuntando a su servidor) y comprobar la nueva fecha:
  ```bash
  echo | openssl s_client -connect mail.corvimet.cl:993 -servername mail.corvimet.cl | openssl x509 -noout -enddate -ext subjectAltName
  ```
- **Alternativa:** delegar `_acme-challenge.corvimet.cl` a los NS de cPanelHost, si su soporte confirma que funciona.
- Con el certificado resuelto, reponer HSTS con `includeSubDomains` (y luego `preload`), tras comprobar que todos los subdominios en uso abren por HTTPS.

## 9. Seguimiento

| Cuándo | Qué | Responsable |
|---|---|---|
| Primeros 7 días | Pedidos y correos una vez al día; errores del Worker en el panel | Desarrollador |
| Semanas 1 a 8 | Search Console contra la [línea base](06-linea-base-seo.md): clics, posiciones y 404 | Desarrollador |
| Antes del 21 de enero | Certificado del correo (§8) | Encargado, desarrollador |
| Desde 30 días después del cambio B | Decidir el destino del correo ([03 §3](03-google-correo-migracion.md)). cPanelHost **no** se da de baja mientras aloje las casillas | Corvimet |
| Antes de retirar el WordPress | Reemplazar la ruta por un Custom Domain. Desde ahí ya no se puede volver al sitio antiguo | Desarrollador |

## 10. Fuentes
[Alta del dominio](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/) · [Importar DNS](https://developers.cloudflare.com/dns/manage-dns-records/how-to/import-and-export/) · [Rutas](https://developers.cloudflare.com/workers/configuration/routing/routes/) · [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) · [Universal SSL](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/enable-universal-ssl/) · [Email Service: dominios](https://developers.cloudflare.com/email-service/configuration/domains/) y [precios](https://developers.cloudflare.com/email-service/platform/pricing/) · [Redirección de www](https://developers.cloudflare.com/rules/url-forwarding/examples/redirect-www-to-root/) · [Turnstile: hostnames](https://developers.cloudflare.com/turnstile/additional-configuration/hostname-management/)
