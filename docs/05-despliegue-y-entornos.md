# Despliegue y entornos

Cómo pasa el sitio del computador del desarrollador a corvimet.cl, y cómo lo abre cada persona. El resumen de diseño está en [SSD §6](SSD.md).

---

## 1. En una imagen

```
PC del desarrollador ──git push──► GitHub (Iyov/corvimet.cl) ──Workers Builds──► Cloudflare ◄── NIC Chile: corvimet.cl apunta aquí
  wrangler dev                      código, historial y CI                          servidor: Worker + Static Assets + D1 + R2 + Access
  Flow sandbox                      (no sirve el sitio)                              preview (*.workers.dev) y producción (corvimet.cl)
```

- **No queda nada "en local".** Lo local es solo para desarrollar.
- **GitHub guarda el código**, el historial y ejecuta las verificaciones. No publica el sitio.
- **Cloudflare es el servidor.** Se actualiza solo con cada cambio aprobado en `main`.

## 2. Quién abre qué

| Persona | Dirección | Acceso |
|---|---|---|
| Clientes de Corvimet | `https://corvimet.cl` | Público |
| Administradores de Corvimet | `https://corvimet.cl/admin` | Correo + código de un solo uso (Cloudflare Access) |
| Cliente revisando el avance | `https://prueba.corvimet.workers.dev` (última versión aprobada en `main`) | Público, con `X-Robots-Tag: noindex` |
| Revisión de una rama o PR | `https://<rama>-prueba.corvimet.workers.dev` | Público, con `noindex` (Access desactivado a pedido del cliente) |
| Desarrollador | `http://localhost:8787` (`wrangler dev`) · `http://127.0.0.1:8765` (fase 0, `tools/serve.py`) | Local |

## 3. Preparación (una sola vez)

### 3.1 Cuenta de Cloudflare
1. Crear la cuenta **a nombre de Corvimet** (con un correo del negocio). El desarrollador queda como miembro **Administrator** (decisión D14, pendiente de confirmar).
2. Activar **2FA** para todos los miembros.
3. Subdominio `*.workers.dev` de la cuenta: `corvimet` (worker `prueba`).

### 3.2 Conectar el repositorio (Workers Builds)
1. Workers & Pages → **Create** → **Import a repository** → GitHub → `Iyov/corvimet.cl`.
2. Production branch: `main`. Build command: vacío en la fase 0 (`npm ci && npm run build` desde la etapa 4). Deploy command: `npx wrangler deploy`.
3. Activar **builds de ramas que no son de producción**, para que cada rama o PR genere una versión de preview.
4. En GitHub, mantener la protección de `main`: PR con el check `verify` en verde.

### 3.3 Recursos (etapa 4 en adelante)
Creados el 2026-12-21 en la cuenta de Corvimet (región `enam`; D1 no ofrece Sudamérica):

| Recurso | Nombre | ID | Uso |
|---|---|---|---|
| D1 | `corvimet` | `d8ceda17-6032-4f06-a86b-a0f2b37ec4b5` | Producción (`d1_databases` de `wrangler.jsonc`) |
| D1 | `corvimet-preview` | `d7f6bbea-c25f-4a00-b29b-2edaf0d619ee` | Previews de ramas y PR (`previews.d1_databases`) |
| R2 | `corvimet-media` | creado el 2026-12-22 | Fotos de producción (binding `MEDIA`) |
| R2 | `corvimet-media-preview` | creado el 2026-12-22 | Fotos de las previews (`previews.r2_buckets`) |

R2 se activa una sola vez en el panel (R2 → Activar R2; hecho el 2026-12-22). Sin eso, wrangler responde `Please enable R2 through the Cloudflare Dashboard. [code: 10042]`. Creación de los buckets:

```bash
npx wrangler r2 bucket create corvimet-media
npx wrangler r2 bucket create corvimet-media-preview
```
Sin los buckets, el despliegue falla.

```bash
# Migraciones (las aplicadas no se editan: siempre una nueva en migrations/)
npx wrangler d1 migrations apply corvimet --local                                     # local (wrangler dev)
npx wrangler d1 migrations apply corvimet-preview --remote -c wrangler.d1-preview.jsonc
npx wrangler d1 migrations apply corvimet --remote                                    # producción
```
`wrangler.d1-preview.jsonc` existe solo porque wrangler no lee las bases del bloque `previews`.

La carga inicial (`migrations/0002_semilla.sql`) salió de `config/catalogo.json` con `tools/semilla.py`. Desde entonces, **el precio, la oferta, el estado, la descripción y la ficha técnica vigentes están en D1**. `catalogo.json` sigue generando el HTML estático, que se usa como respaldo si D1 falla.

### 3.4 Secretos (nunca en el repo)
```bash
npx wrangler secret put FLOW_API_KEY         # lo ingresa el titular de Flow
npx wrangler secret put FLOW_SECRET_KEY      # lo ingresa el titular de Flow
npx wrangler secret put TURNSTILE_SECRET     # producción

# Previews: no heredan los secretos de producción.
npx wrangler preview base-config secret put TURNSTILE_SECRET        # para las previews nuevas
npx wrangler preview secret put TURNSTILE_SECRET --name <rama>      # para una preview ya creada
```
- **Turnstile (etapa 2):** mientras no exista el widget real, el sitio usa la *sitekey* de prueba pública `1x00000000000000000000AA` (`config/contenido.json` → `contacto.sitekey`) y el Worker el secreto de prueba `1x0000000000000000000000000000000AA`: siempre validan y muestran el aviso "Solo para pruebas". Al publicar: crear el widget con los hostnames `corvimet.cl` y `prueba.corvimet.workers.dev`, poner su *sitekey* en `contenido.json` y su secreto con los comandos de arriba.
- **Correo del formulario:** `EMAIL_MODE` (`vars` y `previews.vars` de `wrangler.jsonc`) es `"simulado"`: no envía nada y el sitio lo avisa. Para activarlo: `corvimet.cl` en Cloudflare DNS, dominio habilitado en Email Service, binding `"send_email": [{ "name": "EMAIL" }]`, `EMAIL_MODE: "real"` y plan Workers Paid (la confirmación al remitente va a direcciones no verificadas).
- **Límite de envíos:** binding `CONTACT_LIMITER` (5 por minuto por IP); las previews usan otro `namespace_id`.
- Las claves de **producción** de Flow las escribe el titular de la cuenta directamente en el prompt o en el panel. No se envían por correo ni por WhatsApp.
- Preview, local y el sitio de prueba usan las claves **sandbox** de Flow (`FLOW_API_BASE` en `wrangler.jsonc`). Se obtienen en `https://sandbox.flow.cl/app/web/misDatos.php`. En las previews: `npx wrangler preview base-config secret put FLOW_API_KEY` (y `FLOW_SECRET_KEY`). Sin claves, el carrito funciona y ofrece WhatsApp en vez del pago.
- Al publicar: `FLOW_API_BASE` pasa a `https://www.flow.cl/api` junto con las claves reales.
- Local: archivo `.dev.vars` (en `.gitignore`).

### 3.5 Cloudflare Access (mantenedor y preview)
**Hecho el 2026-12-22:** aplicación "Mantenedor" con los cuatro destinos de abajo, política "Administradores del mantenedor" (Allow) para 2 correos, y sesión de 24 h. Proveedor One-time PIN agregado en Integraciones → Proveedores de identidad: sin él, la pantalla de ingreso solo ofrece una cuenta de Cloudflare. AUD en `wrangler.jsonc`.

1. Panel → Zero Trust → Controles de Access → Aplicaciones → Crear → Autoalojada y privada. La opción "Workers" protege el worker **completo** (sin rutas); para limitarlo a `/admin`, usar "Agregar nombre de host público" → "Cambiar a entrada personalizada" y escribir `prueba.corvimet.workers.dev/admin`, `prueba.corvimet.workers.dev/api/admin`, `*-prueba.corvimet.workers.dev/admin` y `*-prueba.corvimet.workers.dev/api/admin`.
2. Aplicación "Mantenedor":
   - **Rutas:** `/admin` y `/api/admin`, con sus subrutas. En prueba, en el hostname `prueba.corvimet.workers.dev`; al publicar, en `corvimet.cl`. Para las previews, los mismos caminos en `*-prueba.corvimet.workers.dev`.
   - **Política:** Allow para la lista de correos de los administradores.
   - **Método:** One-time PIN o Google.
3. Copiar el **Application Audience (AUD) Tag** (también aparece como `kid=` en la redirección al login) a `ACCESS_AUD`, en `vars` y `previews.vars` de `wrangler.jsonc`. `ACCESS_TEAM_DOMAIN` ya es `plain-brook-8d73.cloudflareaccess.com`.
4. El Worker valida el JWT en cada `/api/admin/*` (firma, `aud`, `iss`, vencimiento). **Sin `ACCESS_AUD` rechaza toda la API del mantenedor**: es lo que pasa hasta crear la aplicación.
5. Local: `ADMIN_DEV_EMAIL=<correo>` en `.dev.vars` entra sin Access, solo en `localhost`. `verify.py` falla si esa variable aparece en `wrangler.jsonc`.
6. Para agregar o quitar administradores: editar la política "Administradores del mantenedor" (no hay que tocar el código).
7. El resto del sitio sigue sin Access (decisión del cliente). Si se necesita en las previews: en el worker, Access → "Solo previsualizaciones".

## 4. Flujo diario de trabajo
1. `git switch -c etapa-2/fichas`
2. Desarrollar en local: `npm ci`, `python tools/harden.py` y `npx wrangler dev` (sitio + Worker, con `TURNSTILE_SECRET` de prueba en `.dev.vars`). Solo estático: `python tools/serve.py`.
3. Verificar: `python tools/verify.py` · `npm run typecheck && npm test` (Worker) · `node tools/check-browser.mjs …` (Chrome Canary, también con `MOBILE=1`).
4. `git push` y abrir el PR. CI corre las verificaciones y Workers Builds crea la **preview**.
5. Se comparte la URL de preview con el cliente; el cliente aprueba.
6. Merge a `main`, que **despliega a producción**.
7. Si algo falla: Workers → Deployments → **Rollback** a la versión anterior (o `npx wrangler rollback`).

Migraciones de D1: aplicar en preview, probar, y aplicar en producción **antes** del merge que las necesita (comandos en §3.3).

## 5. Paso a producción con el dominio (una vez, al final)
Resumen; el runbook completo de 10 pasos, con correo y SEO, está en [03 §4](03-google-correo-migracion.md).
1. Exportar la zona DNS desde cPanelHost (incluye MX, SPF, DKIM y TXT).
2. Agregar `corvimet.cl` a Cloudflare e importar y revisar la zona.
3. Workers → prueba (renombrar si corresponde) → Settings → **Domains & Routes** → Custom Domain `corvimet.cl` (y `www`, con 301 a uno solo).
4. En **NIC Chile**, cambiar los NS a los dos que indique Cloudflare (lo hace el titular).
5. Día 0: verificar el sitio, la compra en producción de bajo monto, el correo y el sitemap en Search Console.
6. Mantener cPanelHost de respaldo 30 días como mínimo; luego darlo de baja.

## 6. Operación
| Tarea | Frecuencia | Cómo |
|---|---|---|
| Revisar pedidos con pago sin confirmar | Diaria (automatizable) | Mantenedor → Pedidos → "pendiente_pago" de más de 1 hora → "Consultar en Flow" |
| Respaldo de D1 | Automático (Time Travel) + export semanal a R2 | Cron y `wrangler d1 export` |
| Actualizar dependencias | Cuando avise Dependabot | PR, CI en verde y merge |
| Renovar `security.txt` | Anual (`Expires`) | `config/security.txt` → `harden.py` |
| Revisar Search Console y GA4 | Semanal las primeras 8 semanas; mensual después | Comparar con la línea base |
| Revisar cabeceras | Tras cada cambio de CSP | securityheaders.com y Mozilla Observatory |

## 7. Costos de infraestructura
Con el tráfico esperado, todo cabe en el **plan gratuito** de Cloudflare (Workers, D1, R2 y Access hasta 50 usuarios; ver [SSD §6.5](SSD.md)). Fuera de Cloudflare:
- Dominio `.cl` en NIC Chile (lo paga el titular, como hoy).
- Comisiones de Flow por venta.
- Correo, si se elige Google Workspace ([03 §3](03-google-correo-migracion.md)).
