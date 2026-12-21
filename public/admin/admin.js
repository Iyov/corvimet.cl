/* Mantenedor de Corvimet (etapa 4). harden.py lo publica en /admin/admin.js.
   Habla con /api/admin/* (protegida por Cloudflare Access; el Worker valida el JWT).
   Todo el DOM se arma con createElement/textContent: compatible con Trusted Types y la CSP del sitio. */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var productos = [];
  var actual = null;

  var CAMPOS = {
    price_clp: "Precio", sale_price_clp: "Precio de oferta", sale_from: "Oferta desde", sale_to: "Oferta hasta",
    visible: "Visible", sold_out: "Agotado", short_desc: "Descripción", specs: "Ficha técnica"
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
    ["productos", "editor", "historial"].forEach(function (s) { $(s).hidden = s !== seccion; });
    document.querySelectorAll("[data-pestana]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.pestana === seccion || (seccion === "editor" && b.dataset.pestana === "productos")));
    });
    window.scrollTo(0, 0);
  }

  document.querySelectorAll("[data-pestana]").forEach(function (b) {
    b.addEventListener("click", function () {
      aviso("");
      if (b.dataset.pestana === "historial") cargarHistorial();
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
      $("t-editor").textContent = actual.nombre;
      form.precio.value = actual.precio;
      form.oferta_precio.value = actual.oferta.precio || "";
      form.oferta_desde.value = actual.oferta.desde || "";
      form.oferta_hasta.value = actual.oferta.hasta || "";
      form.visible.checked = actual.visible;
      form.agotado.checked = actual.agotado;
      form.descripcion.value = actual.descripcion;
      vaciar($("specs"));
      actual.especificaciones.forEach(function (s) { filaSpec(s.k, s.v); });
      $("ver-producto").href = "/producto/" + actual.slug + "/";
      limpiarErrores();
      previa();
      mostrar("editor");
    });
  }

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

  var NOMBRE_CAMPO = { precio: "precio", "oferta.precio": "oferta_precio", "oferta.desde": "oferta_desde", "oferta.hasta": "oferta_hasta", descripcion: "descripcion" };

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (!actual) return;
    limpiarErrores();
    var specs = [];
    $("specs").querySelectorAll(".spec").forEach(function (f) {
      var k = f.querySelector("[data-spec=k]").value.trim();
      var v = f.querySelector("[data-spec=v]").value.trim();
      if (k || v) specs.push({ k: k, v: v });
    });
    var cuerpo = {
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
    aviso("Guardando…");
    api("/api/admin/productos/" + encodeURIComponent(actual.slug), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo)
    }).then(function (d) {
      if (d.ok) {
        actual = d.producto;
        aviso(d.cambios ? "Guardado. Los cambios ya se ven en el sitio." : "No había cambios que guardar.", "ok");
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

  // ---------- historial
  function cargarHistorial() {
    api("/api/admin/historial?limite=200").then(function (d) {
      if (!d.ok) return aviso(errorGeneral(d), "error");
      var cuerpo = $("lista-historial");
      vaciar(cuerpo);
      var valor = function (campo, v) {
        if (v === null || v === undefined) return "—";
        if (campo === "price_clp" || campo === "sale_price_clp") return clp(Number(v));
        if (campo === "visible" || campo === "sold_out") return v === "1" ? "Sí" : "No";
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
