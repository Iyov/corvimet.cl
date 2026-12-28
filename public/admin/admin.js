/* Mantenedor de Corvimet (etapa 4). harden.py lo publica en /admin/admin.js.
   Habla con /api/admin/* (protegida por Cloudflare Access; el Worker valida el JWT).
   Todo el DOM se arma con createElement/textContent: compatible con Trusted Types y la CSP del sitio. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var productos = [];
  var categorias = [];
  var actual = null; // producto en edición; null al crear uno nuevo

  var CAMPOS = {
    creado: "Producto creado", name: "Nombre", slug: "Dirección", categoria: "Categoría", kind: "Tipo",
    capacity_l: "Capacidad", motor: "Motor", sku: "Código", featured: "Destacado",
    price_clp: "Precio", sale_price_clp: "Precio de oferta", sale_from: "Oferta desde", sale_to: "Oferta hasta",
    visible: "Visible", sold_out: "Agotado", short_desc: "Descripción", specs: "Ficha técnica",
    status: "Estado del pedido", review: "Revisión del pago",
    foto_subida: "Foto subida", foto_borrada: "Foto borrada", foto_principal: "Foto principal", foto_alt: "Texto de foto", foto_orden: "Orden de fotos"
  };

  var FECHA = { dateStyle: "long", timeStyle: "short" };
  function fecha(d) { return d.toLocaleString("es-CL", FECHA); }

  function clp(n) { return "$" + String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }

  function el(tag, props, hijos) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === "texto") e.textContent = props[k];
      else if (k === "clase") e.className = props[k];
      else e.setAttribute(k, props[k]);
    });
    (hijos || []).forEach(function (h) { if (h) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
    return e;
  }

  function vaciar(nodo) { while (nodo.firstChild) nodo.removeChild(nodo.firstChild); }

  function aviso(texto, tipo) {
    var a = $("aviso");
    a.textContent = texto;
    a.className = "aviso" + (tipo ? " " + tipo : "");
    a.hidden = !texto;
  }

  function api(ruta, opciones) {
    opciones = opciones || {};
    opciones.headers = Object.assign({ Accept: "application/json" }, opciones.headers || {});
    opciones.credentials = "same-origin";
    return fetch(ruta, opciones).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: "respuesta" }; }).then(function (d) {
        d.estado = r.status;
        return d;
      });
    });
  }

  function errorGeneral(d) {
    if (d.estado === 403 && d.error === "acceso") {
      return "No tienes acceso. Entra con tu correo autorizado (Cloudflare Access) y recarga la página.";
    }
    return "No se pudo completar la operación (" + (d.error || "error") + "). Inténtalo de nuevo.";
  }

  // ---------- pestañas
  function mostrar(seccion) {
    ["productos", "editor", "pedidos", "historial"].forEach(function (s) { $(s).hidden = s !== seccion; });
    document.querySelectorAll("[data-pestana]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.pestana === seccion || (seccion === "editor" && b.dataset.pestana === "productos")));
    });
    window.scrollTo(0, 0);
  }

  document.querySelectorAll("[data-pestana]").forEach(function (b) {
    b.addEventListener("click", function () {
      aviso("");
      if (b.dataset.pestana === "historial") cargarHistorial();
      else if (b.dataset.pestana === "pedidos") cargarPedidos();
      else cargarProductos();
      mostrar(b.dataset.pestana);
    });
  });

  // ---------- lista
  function estado(p) {
    var chips = [];
    if (p.vigente.oferta) chips.push(el("span", { clase: "chip oferta", texto: "Oferta" }));
    else if (p.oferta.precio) chips.push(el("span", { clase: "chip", texto: "Oferta programada" }));
    if (!p.visible) chips.push(el("span", { clase: "chip oculto", texto: "Oculto" }));
    if (p.agotado) chips.push(el("span", { clase: "chip agotado", texto: "Agotado" }));
    if (!chips.length) chips.push(el("span", { clase: "chip", texto: "Publicado" }));
    return chips;
  }

  function precioHoy(p) {
    return p.vigente.oferta
      ? [el("del", { texto: clp(p.precio) }), el("ins", { clase: "oferta-precio", texto: clp(p.vigente.precio) })]
      : [clp(p.precio)];
  }

  function pintarLista() {
    var filtro = $("buscar").value.trim().toLowerCase();
    var cuerpo = $("lista");
    vaciar(cuerpo);
    productos.filter(function (p) {
      return !filtro || (p.nombre + " " + p.categoria).toLowerCase().indexOf(filtro) >= 0;
    }).forEach(function (p) {
      var boton = el("button", { type: "button", texto: p.nombre });
      boton.addEventListener("click", function () { abrir(p.slug); });
      cuerpo.appendChild(el("tr", {}, [
        el("td", {}, [boton, el("br"), el("small", { clase: "nota", texto: p.categoria })]),
        el("td", {}, precioHoy(p)),
        el("td", {}, estado(p))
      ]));
    });
  }

  function cargarProductos() {
    return api("/api/admin/productos").then(function (d) {
      if (!d.ok) return aviso(errorGeneral(d), "error");
      productos = d.productos;
      categorias = d.categorias || categorias;
      pintarLista();
    }).catch(function () { aviso("Sin conexión. Revisa tu internet e inténtalo de nuevo.", "error"); });
  }

  $("buscar").addEventListener("input", pintarLista);

  // ---------- editor
  var form = $("formulario");

  function filaSpec(k, v) {
    var quitar = el("button", { type: "button", clase: "enlace", texto: "Quitar" });
    var fila = el("div", { clase: "spec" }, [
      el("label", {}, ["Nombre", el("input", { "data-spec": "k", maxlength: "60", value: k || "" })]),
      el("label", {}, ["Valor", el("input", { "data-spec": "v", maxlength: "200", value: v || "" })]),
      quitar
    ]);
    quitar.addEventListener("click", function () { fila.remove(); });
    $("specs").appendChild(fila);
  }

  function abrir(slug) {
    aviso("");
    api("/api/admin/productos/" + encodeURIComponent(slug)).then(function (d) {
      if (!d.ok) return aviso(errorGeneral(d), "error");
      actual = d.producto;
      llenarDatos(actual);
      form.precio.value = actual.precio;
      form.oferta_precio.value = actual.oferta.precio || "";
      form.oferta_desde.value = actual.oferta.desde || "";
      form.oferta_hasta.value = actual.oferta.hasta || "";
      form.visible.checked = actual.visible;
      form.agotado.checked = actual.agotado;
      form.destacado.checked = actual.destacado;
      form.descripcion.value = actual.descripcion;
      vaciar($("specs"));
      actual.especificaciones.forEach(function (s) { filaSpec(s.k, s.v); });
      pintarFotos(actual.fotos || []);
      $("estado-fotos").textContent = "";
      limpiarErrores();
      previa();
      mostrar("editor");
    });
  }

  // ---------- datos del producto (nombre, dirección, categoría…)
  function slugDesde(nombre) {
    return nombre.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
  }

  function opcionesCategoria(elegida) {
    var s = form.categoria;
    vaciar(s);
    if (!elegida) s.appendChild(el("option", { value: "", texto: "Elige una categoría" }));
    categorias.forEach(function (c) {
      var o = el("option", { value: c.slug, texto: c.nombre });
      if (c.slug === elegida) o.selected = true;
      s.appendChild(o);
    });
  }

  function llenarDatos(p) {
    $("t-editor").textContent = p ? p.nombre : "Nuevo producto";
    form.nombre.value = p ? p.nombre : "";
    form.slug.value = p ? p.slug : "";
    form.slug.dataset.tocado = p ? "1" : "";
    opcionesCategoria(p ? p.categoria_slug : "");
    form.tipo.value = p && p.tipo ? p.tipo : "";
    form.capacidad.value = p && p.capacidad ? p.capacidad : "";
    form.motor.value = p && p.motor ? p.motor : "";
    form.sku.value = p && p.sku ? p.sku : "";
    $("ver-producto").hidden = !p;
    if (p) $("ver-producto").href = "/producto/" + p.slug + "/";
    $("fotos").hidden = !p;
    $("guardar").textContent = p ? "Guardar cambios" : "Crear producto (queda oculto)";
  }

  // Al crear, la dirección sigue al nombre hasta que se escriba a mano
  form.nombre.addEventListener("input", function () {
    if (!actual && !form.slug.dataset.tocado) form.slug.value = slugDesde(form.nombre.value);
  });
  form.slug.addEventListener("input", function () { form.slug.dataset.tocado = "1"; });

  $("nuevo").addEventListener("click", function () {
    aviso("");
    actual = null;
    llenarDatos(null);
    form.precio.value = "";
    form.oferta_precio.value = "";
    form.oferta_desde.value = "";
    form.oferta_hasta.value = "";
    form.visible.checked = false;
    form.agotado.checked = false;
    form.destacado.checked = false;
    form.descripcion.value = "";
    vaciar($("specs"));
    limpiarErrores();
    previa();
    mostrar("editor");
    form.nombre.focus();
  });

  function previa() {
    var normal = Number(form.precio.value);
    var oferta = Number(form.oferta_precio.value);
    var caja = $("previa-precio");
    vaciar(caja);
    var texto = "";
    if (oferta && normal && oferta < normal) {
      var ahora = new Date();
      var desde = form.oferta_desde.value ? new Date(form.oferta_desde.value) : null;
      var hasta = form.oferta_hasta.value ? new Date(form.oferta_hasta.value) : null;
      var activa = (!desde || desde <= ahora) && (!hasta || ahora < hasta);
      caja.appendChild(el("del", { texto: clp(normal) }));
      caja.appendChild(el("ins", { clase: "oferta-precio", texto: clp(oferta) }));
      texto = activa ? "La oferta se ve en el sitio ahora" : (hasta && hasta <= ahora ? "La oferta ya terminó" : "La oferta está programada");
      texto += (desde ? ", desde el " + fecha(desde) : "") + (hasta ? ", hasta el " + fecha(hasta) : ", sin fecha de término") + ".";
      if (!activa) texto += " Mientras no esté activa se muestra " + clp(normal) + ".";
    } else if (normal) {
      caja.textContent = clp(normal);
      texto = oferta ? "La oferta debe ser menor que el precio normal." : "Sin oferta.";
    }
    $("previa-texto").textContent = texto;
  }

  ["precio", "oferta_precio", "oferta_desde", "oferta_hasta"].forEach(function (n) {
    form[n].addEventListener("input", previa);
  });

  $("quitar-oferta").addEventListener("click", function () {
    form.oferta_precio.value = "";
    form.oferta_desde.value = "";
    form.oferta_hasta.value = "";
    previa();
  });
  $("agregar-spec").addEventListener("click", function () { filaSpec("", ""); });
  $("volver").addEventListener("click", function () { aviso(""); cargarProductos(); mostrar("productos"); });

  function limpiarErrores() {
    form.querySelectorAll(".campo-error").forEach(function (e) { e.remove(); });
  }

  var NOMBRE_CAMPO = { nombre: "nombre", slug: "slug", categoria: "categoria", tipo: "tipo", capacidad: "capacidad", motor: "motor", sku: "sku", precio: "precio", "oferta.precio": "oferta_precio", "oferta.desde": "oferta_desde", "oferta.hasta": "oferta_hasta", descripcion: "descripcion" };

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    limpiarErrores();
    var specs = [];
    $("specs").querySelectorAll(".spec").forEach(function (f) {
      var k = f.querySelector("[data-spec=k]").value.trim();
      var v = f.querySelector("[data-spec=v]").value.trim();
      if (k || v) specs.push({ k: k, v: v });
    });
    var cuerpo = {
      nombre: form.nombre.value,
      slug: form.slug.value.trim(),
      categoria: form.categoria.value,
      tipo: form.tipo.value.trim() || null,
      capacidad: form.capacidad.value ? Number(form.capacidad.value) : null,
      motor: form.motor.value || null,
      sku: form.sku.value.trim() || null,
      destacado: form.destacado.checked,
      precio: Number(form.precio.value),
      oferta: form.oferta_precio.value
        ? { precio: Number(form.oferta_precio.value), desde: form.oferta_desde.value || null, hasta: form.oferta_hasta.value || null }
        : null,
      visible: form.visible.checked,
      agotado: form.agotado.checked,
      descripcion: form.descripcion.value,
      especificaciones: specs
    };
    var boton = form.querySelector("button[type=submit]");
    boton.disabled = true;
    var creando = !actual;
    if (creando && !cuerpo.slug) delete cuerpo.slug;
    aviso(creando ? "Creando…" : "Guardando…");
    api(creando ? "/api/admin/productos" : "/api/admin/productos/" + encodeURIComponent(actual.slug), {
      method: creando ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo)
    }).then(function (d) {
      if (d.ok) {
        var cambioDireccion = actual && actual.slug !== d.producto.slug;
        actual = d.producto;
        llenarDatos(actual);
        pintarFotos(actual.fotos || []);
        if (creando) aviso("Producto creado y oculto. Sube sus fotos, revisa la ficha y marca «Visible en el sitio» cuando esté listo.", "ok");
        else if (cambioDireccion) aviso("Guardado. La dirección antigua ya lleva a la nueva.", "ok");
        else aviso(d.cambios ? "Guardado. Los cambios ya se ven en el sitio." : "No había cambios que guardar.", "ok");
        return;
      }
      if (d.error === "datos" && d.campos) {
        var lista = [];
        Object.keys(d.campos).forEach(function (k) {
          lista.push(d.campos[k]);
          var campo = form[NOMBRE_CAMPO[k]];
          if (campo) campo.parentNode.appendChild(el("span", { clase: "campo-error", texto: d.campos[k] }));
        });
        aviso("Revisa los datos: " + lista.join(" "), "error");
      } else {
        aviso(errorGeneral(d), "error");
      }
    }).catch(function () {
      aviso("Sin conexión: no se guardó. Inténtalo de nuevo.", "error");
    }).then(function () { boton.disabled = false; });
  });

  // ---------- fotos
  var ANCHOS = [480, 768, 1200, 1600];

  function rutaFotos(id) {
    return "/api/admin/productos/" + encodeURIComponent(actual.slug) + "/fotos" + (id ? "/" + id : "");
  }

  function respuestaFotos(d) {
    if (d.ok) { pintarFotos(d.fotos); return true; }
    var campos = d.campos ? Object.keys(d.campos).map(function (k) { return d.campos[k]; }).join(" ") : "";
    $("estado-fotos").textContent = campos || errorGeneral(d);
    return false;
  }

  function accionFoto(id, metodo, cuerpo) {
    var opciones = { method: metodo };
    if (cuerpo) {
      opciones.headers = { "Content-Type": "application/json" };
      opciones.body = JSON.stringify(cuerpo);
    }
    return api(rutaFotos(id), opciones).then(respuestaFotos).catch(function () {
      $("estado-fotos").textContent = "Sin conexión: no se guardó.";
    });
  }

  function pintarFotos(fotos) {
    var lista = $("lista-fotos");
    vaciar(lista);
    if (!fotos.length) {
      lista.appendChild(el("li", { clase: "nota", texto: "Sin fotos subidas: el sitio muestra la foto actual." }));
      return;
    }
    fotos.forEach(function (f, i) {
      var alt = el("input", { value: f.alt, maxlength: "160", "aria-label": "Texto alternativo" });
      var guardarAlt = el("button", { type: "button", texto: "Guardar texto" });
      guardarAlt.addEventListener("click", function () { accionFoto(f.id, "PATCH", { alt: alt.value }); });
      var acciones = el("div", { clase: "foto-acciones" });
      if (!f.principal) {
        var principal = el("button", { type: "button", texto: "Usar como principal" });
        principal.addEventListener("click", function () { accionFoto(f.id, "PATCH", { principal: true }); });
        acciones.appendChild(principal);
      } else {
        acciones.appendChild(el("span", { clase: "chip oferta", texto: "Principal" }));
      }
      if (i > 0) {
        var arriba = el("button", { type: "button", texto: "↑", "aria-label": "Mover antes" });
        arriba.addEventListener("click", function () { accionFoto(f.id, "PATCH", { orden: "arriba" }); });
        acciones.appendChild(arriba);
      }
      if (i < fotos.length - 1) {
        var abajo = el("button", { type: "button", texto: "↓", "aria-label": "Mover después" });
        abajo.addEventListener("click", function () { accionFoto(f.id, "PATCH", { orden: "abajo" }); });
        acciones.appendChild(abajo);
      }
      var borrar = el("button", { type: "button", clase: "peligro", texto: "Borrar" });
      borrar.addEventListener("click", function () {
        if (!borrar.classList.contains("confirmar")) {
          borrar.classList.add("confirmar");
          borrar.textContent = "¿Borrar? Confirmar";
          return;
        }
        accionFoto(f.id, "DELETE");
      });
      acciones.appendChild(borrar);
      lista.appendChild(el("li", { clase: "foto" + (f.principal ? " principal" : "") }, [
        el("img", { src: f.miniatura, alt: f.alt || "Foto de " + actual.nombre, width: "480", height: String(Math.round(480 * f.alto / f.ancho)) }),
        el("label", {}, ["Texto alternativo", alt]),
        guardarAlt,
        acciones
      ]));
    });
  }

  function aBlob(canvas, tipo, calidad) {
    return new Promise(function (ok) { canvas.toBlob(ok, tipo, calidad); });
  }

  // Redimensiona en el navegador: corrige la orientación, quita los metadatos (EXIF, GPS) y genera cada ancho.
  function prepararFoto(archivo) {
    if (archivo.size > 25 * 1024 * 1024) return Promise.reject(new Error("La foto pesa más de 25 MB."));
    return createImageBitmap(archivo, { imageOrientation: "from-image" }).then(function (bmp) {
      var W = bmp.width, H = bmp.height;
      var anchos = ANCHOS.filter(function (w) { return w <= W; });
      if (!anchos.length) throw new Error("La foto debe medir al menos 480 px de ancho.");
      var formato = null;
      var datos = new FormData();
      var cadena = Promise.resolve();
      anchos.forEach(function (w) {
        cadena = cadena.then(function () {
          var h = Math.round(w * H / W);
          var c = document.createElement("canvas");
          c.width = w; c.height = h;
          var ctx = c.getContext("2d");
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(bmp, 0, 0, w, h);
          var intento = formato === "jpg" ? aBlob(c, "image/jpeg", 0.85) : aBlob(c, "image/webp", 0.82);
          return intento.then(function (b) {
            if (!b || b.type !== "image/webp") {
              // El navegador no codifica WebP (Safari antiguo): todo en JPEG
              formato = "jpg";
              return aBlob(c, "image/jpeg", 0.85);
            }
            formato = "webp";
            return b;
          }).then(function (b) {
            datos.append("w" + w, b, "foto-" + w + "." + (formato === "jpg" ? "jpg" : "webp"));
          });
        });
      });
      return cadena.then(function () {
        var mayor = anchos[anchos.length - 1];
        datos.append("ancho", String(mayor));
        datos.append("alto", String(Math.round(mayor * H / W)));
        datos.append("alt", actual.nombre);
        bmp.close();
        // Si hubo que pasar a JPEG a mitad de camino, se rehace todo en JPEG
        var tipos = [];
        datos.forEach(function (v) { if (v instanceof Blob) tipos.push(v.type); });
        if (tipos.some(function (t) { return t !== tipos[0]; })) throw new Error("reintentar-jpeg");
        return datos;
      });
    });
  }

  $("subir-fotos").addEventListener("change", function (ev) {
    var archivos = Array.prototype.slice.call(ev.target.files || []);
    ev.target.value = "";
    var estado = $("estado-fotos");
    var cadena = Promise.resolve();
    archivos.forEach(function (archivo, i) {
      cadena = cadena.then(function () {
        estado.textContent = "Preparando y subiendo foto " + (i + 1) + " de " + archivos.length + "…";
        return prepararFoto(archivo).then(function (datos) {
          return api(rutaFotos(), { method: "POST", body: datos });
        }).then(function (d) {
          if (!respuestaFotos(d)) throw new Error("detener");
        });
      });
    });
    cadena.then(function () {
      if (archivos.length) estado.textContent = archivos.length === 1 ? "Foto subida y publicada." : "Fotos subidas y publicadas.";
    }).catch(function (e) {
      if (e && e.message !== "detener") estado.textContent = e.message === "reintentar-jpeg"
        ? "No se pudo preparar la foto en este navegador. Prueba con Chrome o Edge."
        : (e && e.message) || "No se pudo subir la foto.";
    });
  });

  // ---------- pedidos
  var ESTADOS = { pendiente_pago: "Pago pendiente", pagado: "Pagado", rechazado: "Pago rechazado", anulado: "Anulado", despachado: "Despachado", entregado: "Entregado" };
  // Botón para pasar de un estado a otro; los que faltan aquí usan el nombre del estado
  var ACCIONES = { "pagado>despachado": "Marcar despachado", "despachado>entregado": "Marcar entregado", "despachado>pagado": "Volver a pagado", "entregado>despachado": "Volver a despachado" };

  function moverPedido(p, estado) {
    aviso("Guardando…");
    api("/api/admin/pedidos/" + encodeURIComponent(p.numero), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estado: estado })
    }).then(function (d) {
      if (d.ok) aviso("Pedido " + p.numero + ": " + ESTADOS[d.pedido.estado].toLowerCase() + "." + (p.estado === "pagado" && estado === "anulado" ? " La devolución del dinero se hace en Flow." : ""), "ok");
      else if (d.error === "cambio" || d.error === "datos") aviso("El pedido cambió mientras lo mirabas. Revisa su estado e inténtalo de nuevo.", "error");
      else return aviso(errorGeneral(d), "error");
      return cargarPedidos();
    }).catch(function () { aviso("Sin conexión: no se guardó. Inténtalo de nuevo.", "error"); });
  }

  /* Si el aviso de Flow se perdió, pregunta el resultado y actualiza el pedido. */
  var RESPUESTA_FLOW = { 1: "Flow todavía no registra el pago.", 2: "Flow confirmó el pago. El pedido quedó pagado.", 3: "Flow informa que el pago fue rechazado.", 4: "Flow informa que la orden está anulada.", revision: "Los datos de Flow no coinciden con el pedido: revísalo antes de despachar." };
  function consultarFlow(p) {
    aviso("Consultando en Flow…");
    api("/api/admin/pedidos/" + encodeURIComponent(p.numero) + "/consultar", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
    }).then(function (d) {
      if (d.ok) aviso("Pedido " + p.numero + ": " + (RESPUESTA_FLOW[d.flow] || "Flow respondió un estado desconocido."), d.flow === 2 ? "ok" : d.flow === "revision" ? "error" : "");
      else if (d.error === "flow") aviso("Flow no respondió. Inténtalo de nuevo en unos minutos.", "error");
      else if (d.error === "cambio") aviso("El pedido cambió mientras lo mirabas. Revisa su estado.", "error");
      else aviso(errorGeneral(d), "error");
      return cargarPedidos();
    }).catch(function () { aviso("Sin conexión. Inténtalo de nuevo.", "error"); return cargarPedidos(); });
  }

  function dato(nombre, valor, href) {
    return [el("dt", { texto: nombre }), el("dd", {}, [href ? el("a", { href: href, texto: valor }) : valor])];
  }

  function detallePedido(p) {
    var lista = el("ul", {}, p.items.map(function (i) {
      return el("li", { texto: i.cantidad + " x " + i.nombre + ": " + clp(i.precio * i.cantidad) });
    }));
    var datos = el("dl", {}, [].concat(
      dato("RUT", p.rut), dato("Correo", p.email, "mailto:" + p.email), dato("Teléfono", p.telefono, "tel:" + p.telefono.replace(/[^+\d]/g, "")),
      dato("Dirección", p.direccion), dato("Despacho", "A coordinar (no incluido)"),
      dato("Orden de Flow", p.orden_flow ? String(p.orden_flow) : "—")));
    var acciones = el("div", { clase: "foto-acciones" }, p.siguientes.map(function (s) {
      var anular = s === "anulado";
      var b = el("button", { type: "button", clase: anular ? "peligro" : "", texto: anular ? "Anular pedido" : ACCIONES[p.estado + ">" + s] || ESTADOS[s] });
      b.addEventListener("click", function () {
        if (anular && !b.classList.contains("confirmar")) {
          b.classList.add("confirmar");
          b.textContent = "¿Anular? Confirmar";
          return;
        }
        moverPedido(p, s);
      });
      return b;
    }));
    if (p.consultable) {
      var consulta = el("button", { type: "button", texto: "Consultar en Flow" });
      consulta.addEventListener("click", function () { consulta.disabled = true; consultarFlow(p); });
      acciones.insertBefore(consulta, acciones.firstChild);
    }
    return el("div", { clase: "pedido-detalle" }, [lista, datos, acciones]);
  }

  function cargarPedidos() {
    var estado = $("filtro-pedidos").value;
    return api("/api/admin/pedidos" + (estado ? "?estado=" + estado : "")).then(function (d) {
      if (!d.ok) return aviso(errorGeneral(d), "error");
      var lista = $("lista-pedidos");
      vaciar(lista);
      d.pedidos.forEach(function (p) {
        var caja = el("details", {}, [el("summary", {}, [
          el("strong", { texto: p.numero }),
          el("span", { clase: "chip" + (p.estado === "pagado" ? " pagado" : p.estado === "rechazado" ? " oferta" : ""), texto: ESTADOS[p.estado] }),
          p.revision ? el("span", { clase: "chip oferta", texto: "Revisar pago" }) : null,
          el("span", { clase: "pedido-total", texto: clp(p.total) }),
          el("span", { clase: "nota", texto: p.nombre + " · " + fecha(new Date(p.creado)) })
        ])]);
        if (p.revision) caja.appendChild(el("p", { clase: "aviso error", texto: p.revision + ". Compáralo en el panel de Flow antes de despachar." }));
        caja.addEventListener("toggle", function () {
          if (!caja.open || caja.dataset.cargado) return;
          caja.dataset.cargado = "1";
          api("/api/admin/pedidos/" + encodeURIComponent(p.numero)).then(function (r) {
            if (r.ok) caja.appendChild(detallePedido(r.pedido));
            else aviso(errorGeneral(r), "error");
          }).catch(function () { caja.dataset.cargado = ""; aviso("Sin conexión. Inténtalo de nuevo.", "error"); });
        });
        lista.appendChild(el("li", {}, [caja]));
      });
      if (!d.pedidos.length) lista.appendChild(el("li", { clase: "nota", texto: "No hay pedidos aquí." }));
    }).catch(function () { aviso("Sin conexión. Revisa tu internet e inténtalo de nuevo.", "error"); });
  }

  $("filtro-pedidos").addEventListener("change", cargarPedidos);

  // ---------- historial
  function cargarHistorial() {
    api("/api/admin/historial?limite=200").then(function (d) {
      if (!d.ok) return aviso(errorGeneral(d), "error");
      var cuerpo = $("lista-historial");
      vaciar(cuerpo);
      var valor = function (campo, v) {
        if (v === null || v === undefined) return "—";
        if (campo === "price_clp" || campo === "sale_price_clp") return clp(Number(v));
        if (campo === "visible" || campo === "sold_out" || campo === "featured") return v === "1" ? "Sí" : "No";
        if (campo === "status") return ESTADOS[v] || v;
        if (campo === "capacity_l") return v + " litros";
        if (campo === "sale_from" || campo === "sale_to") return fecha(new Date(v));
        return v;
      };
      d.historial.forEach(function (h) {
        cuerpo.appendChild(el("tr", {}, [
          el("td", { texto: fecha(new Date(h.at)) }),
          el("td", { texto: h.actor }),
          el("td", { texto: h.entity_id }),
          el("td", { texto: CAMPOS[h.field] || h.field }),
          el("td", { texto: valor(h.field, h.old_value) }),
          el("td", { texto: valor(h.field, h.new_value) })
        ]));
      });
      if (!d.historial.length) cuerpo.appendChild(el("tr", {}, [el("td", { colspan: "6", texto: "Todavía no hay cambios." })]));
    }).catch(function () { aviso("Sin conexión. Revisa tu internet e inténtalo de nuevo.", "error"); });
  }

  // ---------- inicio
  api("/api/admin/yo").then(function (d) {
    if (!d.ok) return aviso(errorGeneral(d), "error");
    $("usuario").textContent = d.email;
    cargarProductos();
  }).catch(function () { aviso("Sin conexión. Revisa tu internet e inténtalo de nuevo.", "error"); });
})();
