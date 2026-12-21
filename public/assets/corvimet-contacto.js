/* Formulario de contacto (etapa 2). harden.py lo publica en /assets/corvimet-contacto.js.
   Envía a /api/contact (Worker) con FormData. Turnstile se carga solo cuando el formulario
   se acerca a la pantalla o recibe el foco, para no cargar recursos de terceros a todas las visitas. */
(function () {
  "use strict";
  var form = document.getElementById("corvimet-contacto");
  if (!form) return;
  var contenedor = document.getElementById("corvimet-turnstile");
  var estado = document.getElementById("corvimet-estado");
  var boton = form.querySelector("button[type=submit]");
  var textoBoton = boton.textContent;
  var sitekey = form.dataset.sitekey;
  var widget = null;
  var token = "";
  var cargando = false;
  var CONTACTO = "Escríbenos por WhatsApp al +56 9 4105 8461 o a corvimet.trompos@gmail.com.";

  function mostrar(mensaje, tipo) {
    estado.textContent = mensaje;
    estado.className = estado.className.replace(/\s*corvimet-estado--\w+/g, "") +
      (tipo ? " corvimet-estado--" + tipo : "");
  }

  function renderizar() {
    if (widget !== null || !window.turnstile) return;
    widget = window.turnstile.render(contenedor, {
      sitekey: sitekey,
      language: "es",
      theme: "light",
      size: "flexible",
      callback: function (t) { token = t; },
      "expired-callback": function () { token = ""; },
      "error-callback": function () {
        token = "";
        mostrar("No pudimos cargar la verificación. Recarga la página o " + CONTACTO.charAt(0).toLowerCase() + CONTACTO.slice(1), "error");
      }
    });
  }

  // Trusted Types (CSP: require-trusted-types-for 'script'; trusted-types corvimet): la única URL de
  // script que esta página carga por código es la de Turnstile; cualquier otra se rechaza.
  var TURNSTILE = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  var politica = window.trustedTypes ? window.trustedTypes.createPolicy("corvimet", {
    createScriptURL: function (url) {
      if (url !== TURNSTILE) throw new TypeError("URL de script no permitida");
      return url;
    }
  }) : null;

  function cargarTurnstile() {
    if (cargando) return;
    cargando = true;
    var s = document.createElement("script");
    s.src = politica ? politica.createScriptURL(TURNSTILE) : TURNSTILE;
    // Al terminar de cargar, la API ya está lista (turnstile.ready() no admite scripts asíncronos)
    s.addEventListener("load", renderizar);
    s.addEventListener("error", function () {
      cargando = false;
      mostrar("No pudimos cargar la verificación. " + CONTACTO, "error");
    });
    document.head.appendChild(s);
  }

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entradas) {
      if (entradas.some(function (e) { return e.isIntersecting; })) {
        io.disconnect();
        cargarTurnstile();
      }
    }, { rootMargin: "300px" });
    io.observe(form);
  }
  form.addEventListener("focusin", cargarTurnstile);

  function reiniciarVerificacion() {
    token = "";
    if (widget !== null && window.turnstile) window.turnstile.reset(widget);
  }

  var MENSAJES = {
    verificacion: "No pudimos verificar que no eres un robot. Inténtalo de nuevo.",
    limite: "Enviaste varios mensajes seguidos. Espera un minuto e inténtalo de nuevo."
  };

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (!token) {
      cargarTurnstile();
      mostrar("Espera un momento: estamos verificando que no eres un robot.", "info");
      return;
    }
    var datos = new FormData(form);
    datos.set("cf-turnstile-response", token);
    boton.disabled = true;
    boton.textContent = "Enviando…";
    mostrar("Enviando tu mensaje…", "info");

    fetch(form.action, { method: "POST", body: datos, headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false }; });
      })
      .then(function (res) {
        if (res.ok) {
          form.reset();
          mostrar("¡Gracias! Recibimos tu mensaje y te responderemos pronto." +
            (res.confirmacion ? " Te enviamos una confirmación a tu correo." : "") +
            (res.simulado ? " (Sitio de prueba: el envío de correos aún no está activo.)" : ""), "ok");
        } else if (res.error === "datos" && res.campos) {
          var lista = Object.keys(res.campos).map(function (k) { return res.campos[k]; });
          mostrar(lista.join(" "), "error");
        } else {
          mostrar(MENSAJES[res.error] || "No pudimos enviar tu mensaje. " + CONTACTO, "error");
        }
      })
      .catch(function () {
        mostrar("No pudimos enviar tu mensaje (sin conexión). " + CONTACTO, "error");
      })
      .then(function () {
        boton.disabled = false;
        boton.textContent = textoBoton;
        reiniciarVerificacion();
      });
  });
})();
