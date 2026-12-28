/* Etapa 5: página /carrito/. Usa window.corvimetCarrito (corvimet.js) y la API del Worker (src/tienda.ts).
   El navegador solo guarda qué productos y cuántos: los precios y el total los calcula siempre el servidor. */
(function () {
  "use strict";
  var carrito = window.corvimetCarrito;
  var $ = function (id) { return document.getElementById(id); };
  var form = $("compra");
  if (!carrito || !form) return;
  var estado = $("compra-estado");
  var boton = $("pagar");
  var textoBoton = boton.textContent;
  var total = null;   // último total mostrado; el servidor avisa si ya no coincide
  var consulta = 0;   // descarta respuestas de consultas antiguas
  var widget = null, token = "", cargando = false;
  var CONTACTO = "Escríbenos por WhatsApp al +56 9 4105 8461.";

  function clp(n) { return "$" + String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }

  function el(tag, props, hijos) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === "texto") e.textContent = props[k];
      else if (k === "clase") e.className = props[k];
      else e.setAttribute(k, props[k]);
    });
    (hijos || []).forEach(function (h) { e.appendChild(h); });
    return e;
  }

  function mostrar(nodo, mensaje, tipo) {
    nodo.textContent = mensaje;
    nodo.className = "corvimet-estado" + (tipo ? " corvimet-estado--" + tipo : "");
  }

  function enviar(ruta, datos) {
    return fetch(ruta, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(datos)
    }).then(function (r) { return r.json(); });
  }

  function items() {
    return carrito.leer().map(function (x) { return { slug: x.slug, cantidad: x.cantidad }; });
  }

  // ---------- carrito
  function cambiarCantidad(slug, n) {
    carrito.guardar(carrito.leer().map(function (x) {
      return x.slug === slug ? { slug: slug, cantidad: n, precio: x.precio } : x;
    }).filter(function (x) { return x.cantidad > 0; }));
    cotizar();
  }

  function linea(l) {
    var cantidad = el("input", { type: "number", inputmode: "numeric", min: "1", max: "99", value: String(l.cantidad), "aria-label": "Cantidad de " + l.nombre });
    var menos = el("button", { type: "button", texto: "−", "aria-label": "Quitar uno: " + l.nombre });
    var mas = el("button", { type: "button", texto: "+", "aria-label": "Agregar uno: " + l.nombre });
    var quitar = el("button", { type: "button", clase: "limpiar", texto: "Quitar", "aria-label": "Quitar " + l.nombre });
    menos.disabled = l.cantidad <= 1;
    mas.disabled = l.cantidad >= 99;
    menos.addEventListener("click", function () { cambiarCantidad(l.slug, l.cantidad - 1); });
    mas.addEventListener("click", function () { cambiarCantidad(l.slug, l.cantidad + 1); });
    cantidad.addEventListener("change", function () {
      cambiarCantidad(l.slug, Math.max(1, Math.min(99, parseInt(cantidad.value, 10) || 1)));
    });
    quitar.addEventListener("click", function () { cambiarCantidad(l.slug, 0); });
    return el("li", { clase: "linea" }, [
      el("a", { clase: "linea-nombre", href: "/producto/" + l.slug + "/", texto: l.nombre }),
      el("span", { clase: "linea-unidad", texto: clp(l.precio) + " c/u" }),
      el("div", { clase: "paso" }, [menos, cantidad, mas]),
      el("strong", { clase: "linea-total", texto: clp(l.precio * l.cantidad) }),
      quitar
    ]);
  }

  /* Compara con lo último que vio el comprador, avisa los cambios y guarda lo vigente (RT-09). */
  function avisos(c) {
    var antes = {};
    carrito.leer().forEach(function (x) { antes[x.slug] = x.precio; });
    var lista = c.no_disponibles.map(function (x) {
      return (x.nombre || "Un producto de tu carrito") + (x.motivo === "agotado" ? " está agotado" : " ya no está disponible") + " y lo quitamos.";
    });
    c.lineas.forEach(function (l) {
      if (antes[l.slug] && antes[l.slug] !== l.precio) {
        lista.push("El precio de " + l.nombre + " cambió de " + clp(antes[l.slug]) + " a " + clp(l.precio) + ".");
      }
    });
    carrito.guardar(c.lineas.map(function (l) { return { slug: l.slug, cantidad: l.cantidad, precio: l.precio }; }));
    return lista;
  }

  function pintar(c, pago) {
    var cambios = avisos(c);
    // Un aviso ya visible no se borra con la siguiente consulta sin novedades
    if (cambios.length) mostrar($("carrito-aviso"), cambios.join(" "), "info");
    var hay = c.lineas.length > 0;
    $("carrito-vacio").hidden = hay;
    $("carrito-lleno").hidden = !hay;
    total = c.total;
    var lista = $("lineas");
    lista.replaceChildren.apply(lista, c.lineas.map(linea));
    $("total").textContent = clp(c.total);
    form.hidden = pago === "no";
    $("pago-cerrado").hidden = pago !== "no";
    $("pago-prueba").hidden = pago !== "prueba";
    var wa = $("carrito-wa");
    wa.href = wa.dataset.wa + encodeURIComponent("Hola, quiero cotizar:\n" + c.lineas.map(function (l) {
      return "- " + l.cantidad + " x " + l.nombre + " (" + clp(l.precio) + " c/u)";
    }).join("\n") + "\nTotal: " + clp(c.total));
  }

  function cotizar() {
    var esta = ++consulta;
    if (!carrito.leer().length) {
      pintar({ lineas: [], no_disponibles: [], total: 0 }, "no");
      $("carrito-cargando").hidden = true;
      return;
    }
    boton.disabled = true;
    enviar("/api/carrito", { items: items() }).then(function (d) {
      if (esta !== consulta) return;
      $("carrito-cargando").hidden = true;
      if (d.ok) pintar(d.carrito, d.pago);
      else mostrar($("carrito-aviso"), d.error === "limite" ? "Hiciste muchos cambios seguidos. Espera un minuto y recarga la página." : "No pudimos cargar tu carrito. " + CONTACTO, "error");
    }).catch(function () {
      if (esta !== consulta) return;
      $("carrito-cargando").hidden = true;
      mostrar($("carrito-aviso"), "No pudimos cargar tu carrito (sin conexión). Recarga la página.", "error");
    }).then(function () { if (esta === consulta) boton.disabled = false; });
  }

  // ---------- Turnstile: se carga recién al llegar al formulario
  var TURNSTILE = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  var politica = window.trustedTypes ? window.trustedTypes.createPolicy("corvimet", {
    createScriptURL: function (url) {
      if (url !== TURNSTILE) throw new TypeError("URL de script no permitida");
      return url;
    }
  }) : null;

  function cargarTurnstile() {
    if (cargando || form.hidden) return;
    cargando = true;
    var s = document.createElement("script");
    s.src = politica ? politica.createScriptURL(TURNSTILE) : TURNSTILE;
    s.addEventListener("load", function () {
      widget = window.turnstile.render($("compra-turnstile"), {
        sitekey: form.dataset.sitekey, language: "es", theme: "light", size: "flexible",
        callback: function (t) { token = t; },
        "expired-callback": function () { token = ""; },
        "error-callback": function () { token = ""; mostrar(estado, "No pudimos cargar la verificación. Recarga la página. " + CONTACTO, "error"); }
      });
    });
    s.addEventListener("error", function () { cargando = false; mostrar(estado, "No pudimos cargar la verificación. " + CONTACTO, "error"); });
    document.head.appendChild(s);
  }
  form.addEventListener("focusin", cargarTurnstile);
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entradas) {
      if (entradas.some(function (e) { return e.isIntersecting; })) cargarTurnstile();
    }, { rootMargin: "200px" }).observe(form);
  }

  // ---------- compra
  var ERRORES = {
    verificacion: "No pudimos verificar que no eres un robot. Inténtalo de nuevo.",
    limite: "Hiciste varios intentos seguidos. Espera un minuto e inténtalo de nuevo.",
    pago: "No pudimos conectar con Flow y no se hizo ningún cobro. Inténtalo de nuevo en unos minutos."
  };
  var CAMPOS = ["nombre", "rut", "email", "telefono", "direccion"];

  function marcarErrores(campos) {
    var primero = null;
    CAMPOS.forEach(function (k) {
      var input = form.elements[k];
      var nota = $("error-" + k);
      nota.textContent = campos[k] || "";
      if (campos[k]) {
        input.setAttribute("aria-invalid", "true");
        primero = primero || input;
      } else input.removeAttribute("aria-invalid");
    });
    if (primero) primero.focus();
  }

  function liberar() {
    boton.disabled = false;
    boton.textContent = textoBoton;
    token = "";
    if (widget !== null && window.turnstile) window.turnstile.reset(widget);
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (total === null || boton.disabled) return;
    if (!token) {
      cargarTurnstile();
      mostrar(estado, "Espera un momento: estamos verificando que no eres un robot. Luego vuelve a tocar el botón.", "info");
      return;
    }
    var datos = { items: items(), total_visto: total, turnstile: token };
    CAMPOS.forEach(function (k) { datos[k] = form.elements[k].value; });
    boton.disabled = true;
    boton.textContent = "Preparando el pago…";
    mostrar(estado, "", "");
    marcarErrores({});
    enviar("/api/compra", datos).then(function (d) {
      if (d.ok) {
        // El carrito se vacía en la página de resultado, solo si el pago se confirma
        location.assign(d.destino);
        return;
      }
      liberar();
      if (d.error === "cambio") {
        pintar(d.carrito, d.pago);
        mostrar(estado, "Tu carrito cambió: revisa el total y vuelve a tocar el botón.", "info");
        $("carrito-aviso").scrollIntoView({ block: "center" });
      } else if (d.error === "datos" && d.campos) {
        mostrar(estado, "Revisa los datos marcados.", "error");
        marcarErrores(d.campos);
      } else mostrar(estado, ERRORES[d.error] || "No pudimos iniciar el pago y no se hizo ningún cobro. " + CONTACTO, "error");
    }).catch(function () {
      liberar();
      mostrar(estado, "No pudimos iniciar el pago (sin conexión). Inténtalo de nuevo.", "error");
    });
  });

  // Al volver atrás desde Flow, el navegador puede mostrar la página congelada con el botón desactivado
  window.addEventListener("pageshow", function (e) { if (e.persisted) { liberar(); cotizar(); } });
  cotizar();
})();
