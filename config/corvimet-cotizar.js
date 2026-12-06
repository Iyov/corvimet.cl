/* "Cotizar por WhatsApp" (etapa 2). harden.py lo publica en /assets/corvimet-cotizar.js.
   El enlace ya trae la cantidad 1; aquí solo se actualiza cuando el cliente cambia la cantidad. */
(function () {
  "use strict";
  document.querySelectorAll("a.corvimet-cotizar[data-mensaje]").forEach(function (enlace) {
    var form = enlace.previousElementSibling;
    var campo = form && form.querySelector("input.qty");
    if (!campo) return;
    function actualizar() {
      var n = parseInt(campo.value, 10);
      if (!(n >= 1)) n = 1;
      if (n > 999) n = 999;
      enlace.href = enlace.dataset.wa + enlace.dataset.mensaje.replace("%7Bcantidad%7D", String(n));
    }
    campo.addEventListener("input", actualizar);
    campo.addEventListener("change", actualizar);
    actualizar();
  });
})();
