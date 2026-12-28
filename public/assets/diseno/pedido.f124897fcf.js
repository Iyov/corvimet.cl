/* Etapa 5: página /pedido/resultado/. Muestra el estado guardado en el servidor (GET /api/pedido):
   la confirmación de Flow llega por separado, así que se vuelve a consultar durante un minuto y medio. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var titulo = $("resultado-titulo");
  if (!titulo) return;
  var token = new URLSearchParams(location.search).get("token") || "";
  var intentos = 0;

  function clp(n) { return "$" + String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }

  var TEXTOS = {
    pagado: ["¡Gracias por tu compra!", "Flow confirmó tu pago. Fabricamos a pedido, en 3 a 5 días hábiles, y te contactaremos para coordinar el despacho."],
    pendiente_pago: ["Estamos esperando la confirmación del pago", "Si ya pagaste, no vuelvas a hacerlo: la confirmación puede tardar unos minutos. Recarga esta página o escríbenos con tu número de pedido."],
    rechazado: ["El pago fue rechazado", "Tu pedido no quedó pagado. Tu carrito sigue guardado: puedes intentarlo de nuevo, con otra tarjeta si quieres."],
    anulado: ["El pago no se completó", "El pedido quedó anulado. Tu carrito sigue guardado por si quieres intentarlo de nuevo."],
    revision: ["Estamos revisando tu pago", "Flow nos informó datos que no coinciden con tu pedido. No vuelvas a pagar: escríbenos con tu número de pedido y lo resolvemos."],
    ninguno: ["No encontramos este pedido", "Revisa que la dirección esté completa. Si pagaste, escríbenos y lo buscamos."]
  };

  function pintar(clave, p, d) {
    var grupo = clave === "despachado" || clave === "entregado" ? "pagado" : clave;
    titulo.textContent = TEXTOS[grupo][0];
    $("resultado-texto").textContent = TEXTOS[grupo][1] + (grupo === "pagado" && d.correo ? " También te enviamos el detalle a tu correo." : "");
    $("resultado").dataset.estado = grupo;
    $("resultado-reintentar").hidden = grupo !== "rechazado" && grupo !== "anulado";
    $("resultado-prueba").hidden = !(d && d.prueba);
    $("resultado-detalle").hidden = !p;
    if (!p) return;
    $("resultado-numero").textContent = p.numero;
    $("resultado-total").textContent = clp(p.total);
    var lista = $("resultado-items");
    lista.replaceChildren.apply(lista, p.items.map(function (i) {
      var li = document.createElement("li");
      li.textContent = i.cantidad + " x " + i.nombre + ": " + clp(i.precio * i.cantidad);
      return li;
    }));
    var wa = $("resultado-wa");
    wa.href = wa.dataset.wa + encodeURIComponent("Hola, consulto por mi pedido " + p.numero + ".");
    if (grupo === "pagado" && window.corvimetCarrito) window.corvimetCarrito.pagado(p.numero);
  }

  function consultar() {
    intentos++;
    fetch("/api/pedido?token=" + encodeURIComponent(token), { headers: { Accept: "application/json" } })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.ok) {
          if (d.error === "no_encontrado") pintar("ninguno", null, null);
          else throw new Error(d.error);
          return;
        }
        var p = d.pedido;
        var clave = p.revision && p.estado === "pendiente_pago" ? "revision" : p.estado;
        pintar(clave, p, d);
        if (clave === "pendiente_pago" && intentos < 20) setTimeout(consultar, 4500);
      })
      .catch(function () {
        if (intentos < 20) setTimeout(consultar, 4500);
        else titulo.textContent = "No pudimos consultar tu pedido. Recarga la página.";
      });
  }

  if (token) consultar(); else pintar("ninguno", null, null);
})();
