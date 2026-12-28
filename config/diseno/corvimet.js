/* Etapa 3: diseño nuevo. Lo publica tools/diseno.py en /assets/diseno/corvimet.js.
   Todo es una mejora: sin JS el sitio se navega igual (categorías como enlaces, cotizar con cantidad 1). */
(function () {
  "use strict";

  function normalizar(t) {
    return (t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  }

  /* Menú móvil: cerrar al elegir un enlace (anclas de la misma página) o al tocar fuera */
  var menu = document.querySelector(".menu-movil");
  if (menu) {
    menu.addEventListener("click", function (e) {
      if (e.target.closest("a")) menu.open = false;
    });
    document.addEventListener("click", function (e) {
      if (menu.open && !menu.contains(e.target)) menu.open = false;
    });
  }

  /* Carrito (etapa 5): se guarda en este navegador, sin cookies. Solo qué productos y cuántos; el precio
     guardado es el último que se vio, para avisar si cambió. Lo usan carrito.js y pedido.js. */
  var CLAVE = "corvimet-carrito";
  function leerCarrito() {
    try {
      var v = JSON.parse(localStorage.getItem(CLAVE) || "[]");
      return Array.isArray(v) ? v.filter(function (x) {
        return x && /^[a-z0-9-]{1,80}$/.test(x.slug) && Number.isInteger(x.cantidad) && x.cantidad > 0 && x.cantidad <= 99;
      }).slice(0, 30) : [];
    } catch (e) { return []; }
  }
  function pintarContador() {
    var n = leerCarrito().reduce(function (s, x) { return s + x.cantidad; }, 0);
    document.querySelectorAll("[data-carrito-n]").forEach(function (e) {
      e.textContent = String(n);
      e.hidden = !n;
      e.parentNode.setAttribute("aria-label", n ? "Carrito, " + n + (n === 1 ? " producto" : " productos") : "Carrito");
    });
  }
  function guardarCarrito(lista) {
    try { localStorage.setItem(CLAVE, JSON.stringify(lista)); } catch (e) { return false; }
    pintarContador();
    return true;
  }
  /* Vacía el carrito una sola vez por pedido: recargar el resultado no borra una compra nueva */
  function pagado(numero) {
    try {
      if (localStorage.getItem(CLAVE + "-pagado") === numero) return;
      localStorage.setItem(CLAVE + "-pagado", numero);
    } catch (e) { return; }
    guardarCarrito([]);
  }
  window.corvimetCarrito = { leer: leerCarrito, guardar: guardarCarrito, pagado: pagado };
  pintarContador();
  window.addEventListener("storage", pintarContador);
  window.addEventListener("pageshow", pintarContador);

  /* Tienda: buscador y filtros (categoría, motor, capacidad) sobre las tarjetas ya publicadas */
  var lista = document.getElementById("productos");
  if (lista) {
    var tarjetas = Array.prototype.slice.call(lista.querySelectorAll(".tarjeta"));
    var buscar = document.getElementById("buscar");
    var conteo = document.getElementById("conteo");
    var limpiar = document.getElementById("limpiar");
    var vacio = document.getElementById("vacio");
    var chips = Array.prototype.slice.call(document.querySelectorAll(".chip[data-grupo]"));
    var filtro = { motor: "", cap: "" };

    document.querySelectorAll("[data-solo-js]").forEach(function (el) { el.hidden = false; });

    var params = new URLSearchParams(location.search);
    buscar.value = params.get("q") || "";
    filtro.motor = params.get("motor") || "";
    filtro.cap = params.get("cap") || "";

    function aplicar() {
      var palabras = normalizar(buscar.value).replace(/(\d+)\s*l(?:ts?|itros?)?\b/g, "$1l").split(/\s+/).filter(Boolean);
      var n = 0;
      tarjetas.forEach(function (t) {
        var texto = t.dataset.texto;
        var ok = (!filtro.motor || t.dataset.motor === filtro.motor) &&
          (!filtro.cap || t.dataset.cap === filtro.cap) &&
          palabras.every(function (p) { return texto.indexOf(p) !== -1; });
        t.hidden = !ok;
        if (ok) n++;
      });
      chips.forEach(function (c) {
        c.setAttribute("aria-pressed", String(filtro[c.dataset.grupo] === c.dataset.valor));
      });
      conteo.textContent = n === 1 ? "1 producto" : n + " productos";
      vacio.hidden = n > 0;
      var activo = palabras.length || filtro.motor || filtro.cap;
      limpiar.hidden = !activo;

      var q = new URLSearchParams();
      if (buscar.value.trim()) q.set("q", buscar.value.trim());
      if (filtro.motor) q.set("motor", filtro.motor);
      if (filtro.cap) q.set("cap", filtro.cap);
      var s = q.toString();
      history.replaceState(null, "", location.pathname + (s ? "?" + s : "") + location.hash);
    }

    chips.forEach(function (c) {
      c.addEventListener("click", function () {
        var g = c.dataset.grupo;
        filtro[g] = filtro[g] === c.dataset.valor ? "" : c.dataset.valor;
        aplicar();
      });
    });
    buscar.addEventListener("input", aplicar);
    limpiar.addEventListener("click", function () {
      buscar.value = "";
      filtro.motor = filtro.cap = "";
      aplicar();
      buscar.focus();
    });
    aplicar();
    if (location.hash === "#buscar") buscar.focus();
  }

  /* Ficha: cantidad con botones y enlace de WhatsApp con la cantidad elegida */
  var cantidad = document.getElementById("cantidad");
  var cotizar = document.querySelectorAll("a[data-mensaje]");
  if (cantidad && cotizar.length) {
    function valor() {
      var n = parseInt(cantidad.value, 10);
      return n >= 1 ? Math.min(n, 999) : 1;
    }
    function actualizar() {
      cotizar.forEach(function (a) {
        a.href = a.dataset.wa + a.dataset.mensaje.replace("{cantidad}", String(valor()));
      });
    }
    document.querySelectorAll("[data-paso]").forEach(function (b) {
      b.hidden = false;
      b.addEventListener("click", function () {
        cantidad.value = String(Math.max(1, Math.min(999, valor() + parseInt(b.dataset.paso, 10))));
        actualizar();
      });
    });
    cantidad.addEventListener("input", actualizar);
    cantidad.addEventListener("change", function () { cantidad.value = String(valor()); actualizar(); });
    actualizar();

    /* Agregar al carrito; un producto agotado no muestra el botón (el servidor también lo rechaza) */
    var agregar = document.querySelector("[data-agregar]");
    if (agregar && agregar.dataset.agotado !== "1") {
      agregar.hidden = false;
      agregar.addEventListener("click", function () {
        var slug = agregar.dataset.agregar;
        var lista = leerCarrito();
        var ya = lista.filter(function (x) { return x.slug === slug; })[0];
        var pedidas = (ya ? ya.cantidad : 0) + valor();
        if (ya) ya.cantidad = Math.min(99, pedidas);
        else lista.push({ slug: slug, cantidad: Math.min(99, pedidas) });
        var aviso = document.getElementById("agregado");
        var listo = guardarCarrito(lista);
        aviso.hidden = false;
        document.getElementById("agregado-texto").textContent = !listo
          ? "Tu navegador no permite guardar el carrito. Cotiza por WhatsApp."
          : pedidas > 99 ? "El máximo en línea es 99 unidades. Para más, cotiza por WhatsApp." : "Agregado al carrito.";
      });
    }
  }
})();
