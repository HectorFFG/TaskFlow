import { api, abrirSesion } from "../api/cliente.js";
import { avisar, boton, cabecera, el, icono, iniciales, panel } from "../componentes/dom.js";
import { campo, dialogo, errores, valores } from "../componentes/formularios.js";
import { roles } from "../dominio.js";

export function marca() {
  return el("span", { class: "marca" }, el("span", { class: "marca-icono" }, icono("kanban-fill")), "TaskFlow");
}

export function acceso(alIngresar, mensaje) {
  const alerta = el("div", { role: "alert", class: "alert alert-danger", tabindex: "-1", hidden: !mensaje }, mensaje);
  const enviar = el("button", { type: "submit", class: "btn btn-primary acceso-enviar" }, "Iniciar sesión", icono("arrow-right"));
  const form = el("form", { class: "acceso-form" },
    campo("correo", "Correo electrónico", { tipo: "email", autocomplete: "username", required: true, maxlength: 254, placeholder: "nombre@organización.com" }),
    campo("contrasena", "Contraseña", { tipo: "password", autocomplete: "current-password", required: true, maxlength: 72 }),
    alerta, enviar);
  form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    errores(form, null, alerta);
    enviar.disabled = true;
    enviar.textContent = "Iniciando sesión…";
    try {
      const { datos } = await api("/auth/login", { method: "POST", datos: valores(form), publico: true });
      abrirSesion(datos);
      alIngresar();
    } catch (error) {
      errores(form, error, alerta);
    } finally {
      enviar.disabled = false;
      enviar.replaceChildren("Iniciar sesión", icono("arrow-right"));
    }
  });
  return el("main", { class: "acceso" },
    el("div", { class: "acceso-marca" }, marca()),
    el("section", { class: "acceso-panel" }, el("h1", {}, "Inicia sesión"),
      el("p", {}, "Accede a tus proyectos y tareas."), form),
    el("div", { class: "acceso-lienzo", "aria-hidden": "true" },
      el("div", { class: "dibujo-tablero" }, [0, 1, 2].map((n) => el("div", { class: "dibujo-columna guia-" + n },
        el("div", { class: "dibujo-cabecera" }, el("span"), el("span")),
        [0, 1, ...(n === 1 ? [2] : [])].map(() => el("div", { class: "dibujo-tarjeta" },
          el("span"), el("span"), el("span"))))))));
}

export async function perfil(ctx) {
  const { datos: cuenta } = await api("/auth/me", { signal: ctx.signal });
  const cambiar = () => dialogo({
    titulo: "Cambiar contraseña",
    descripcion: "Después del cambio volverás a iniciar sesión.",
    campos: [
      campo("contrasenaActual", "Contraseña actual", { tipo: "password", required: true, autocomplete: "current-password" }),
      campo("contrasenaNueva", "Contraseña nueva", { tipo: "password", required: true, minlength: 12, maxlength: 72, autocomplete: "new-password",
        ayuda: "Usa al menos 12 caracteres. El límite es de 72 bytes." }),
    ],
    enviar: (datos) => api("/auth/contrasena", { method: "PATCH", datos }),
    alCompletar: () => ctx.salir("Contraseña actualizada. Inicia sesión con la nueva contraseña."),
  });
  return el("div", { class: "pagina" }, cabecera("Mi perfil", "Administra el acceso a tu cuenta."),
    panel("Datos de la cuenta", el("div", { class: "perfil-datos" }, el("span", { class: "avatar avatar-grande" }, iniciales(cuenta.nombre)),
      el("dl", { class: "detalle-datos" }, el("dt", {}, "Nombre"), el("dd", {}, cuenta.nombre),
        el("dt", {}, "Correo electrónico"), el("dd", {}, cuenta.correo), el("dt", {}, "Rol"), el("dd", {}, roles[cuenta.rol])))),
    panel("Seguridad", boton("Cambiar contraseña", cambiar, { simbolo: "key" })));
}

export async function cerrarSesion(salir) {
  try {
    await api("/auth/logout", { method: "POST" });
  } catch (error) {
    if (error.estado === 401) return;
    avisar(error.message, "error");
    return;
  }
  salir("Sesión cerrada.");
}
