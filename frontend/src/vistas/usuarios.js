import { api } from "../api/cliente.js";
import { avisar, boton, cabecera, el, etiqueta, iniciales, paginar, panel, tabla } from "../componentes/dom.js";
import { campo, dialogo, filtros, opcion } from "../componentes/formularios.js";
import { opciones, roles } from "../dominio.js";

export async function usuarios(ctx) {
  const query = ctx.filtros;
  const [{ datos, paginacion }, { datos: catalogo }] = await Promise.all([
    api("/usuarios", { filtros: { limite: 8, ...query }, signal: ctx.signal }),
    api("/roles", { signal: ctx.signal }),
  ]);
  const listaRoles = catalogo.map(({ codigo }) => opcion(codigo, roles[codigo]));
  const confirmar = (mensaje) => { avisar(mensaje); ctx.recargar(); };
  const guardar = (usuario) => dialogo({
    titulo: usuario ? "Editar usuario" : "Crear usuario",
    campos: [
      campo("nombre", "Nombre", { valor: usuario?.nombre, required: true, maxlength: 120 }),
      campo("correo", "Correo electrónico", { valor: usuario?.correo, tipo: "email", required: true, maxlength: 254 }),
      !usuario && campo("rol", "Rol", { lista: listaRoles, valor: "colaborador", required: true }),
      campo("contrasena", usuario ? "Restablecer contraseña" : "Contraseña inicial",
        { tipo: "password", required: !usuario, minlength: 12, maxlength: 72, autocomplete: "new-password",
          ayuda: usuario ? "Déjala vacía para conservar la actual." : "Usa al menos 12 caracteres." }),
    ],
    accion: usuario ? "Guardar cambios" : "Crear usuario",
    enviar: (datos) => {
      if (!datos.contrasena) delete datos.contrasena;
      return api("/usuarios" + (usuario ? "/" + usuario.id : ""), { method: usuario ? "PATCH" : "POST", datos });
    },
    alCompletar: () => confirmar(usuario ? "Usuario actualizado." : "Usuario creado."),
  });
  const cambiarRol = (usuario) => dialogo({
    titulo: "Cambiar rol",
    descripcion: usuario.nombre,
    campos: [campo("rol", "Rol", { valor: usuario.rol, lista: listaRoles, required: true })],
    enviar: (datos) => api("/usuarios/" + usuario.id + "/rol", { method: "PATCH", datos }),
    alCompletar: () => confirmar("Rol actualizado."),
  });
  const activar = (usuario) => dialogo({
    titulo: usuario.activo ? "Desactivar usuario" : "Activar usuario",
    descripcion: usuario.activo ? usuario.nombre + " perderá el acceso y sus sesiones se cerrarán." : usuario.nombre + " podrá volver a iniciar sesión.",
    peligro: usuario.activo, accion: usuario.activo ? "Desactivar" : "Activar",
    enviar: () => api("/usuarios/" + usuario.id + "/activacion", { method: "PATCH", datos: { activo: !usuario.activo } }),
    alCompletar: () => confirmar(usuario.activo ? "Usuario desactivado." : "Usuario activado."),
  });
  const filtrosVista = filtros([
    campo("buscar", "Buscar", { valor: query.buscar, tipo: "search", placeholder: "Nombre o correo", maxlength: 100 }),
    campo("rol", "Rol", { valor: query.rol, lista: [opcion("", "Todos"), ...opciones(roles)] }),
    campo("activo", "Estado", { valor: query.activo, lista: [opcion("", "Todos"), opcion("true", "Activos"), opcion("false", "Desactivados")] }),
  ], (datos) => ctx.ir(ctx.ruta, datos), () => ctx.ir(ctx.ruta));
  return el("div", { class: "pagina" }, cabecera("Usuarios", "Gestiona cuentas, roles y acceso a TaskFlow.",
    boton("Crear usuario", () => guardar(), { clase: "btn btn-primary", simbolo: "person-plus" })),
  panel(null, el("div", {}, filtrosVista,
    tabla("Usuarios", ["Usuario", "Rol", "Estado", "Acciones"], datos.map((u) => [
      el("div", { class: "persona" }, el("span", { class: "avatar" }, iniciales(u.nombre)),
        el("span", {}, el("strong", {}, u.nombre), el("small", {}, u.correo))),
      roles[u.rol], etiqueta(u.activo ? "Activo" : "Desactivado", u.activo ? "finalizado" : "neutra"),
      el("div", { class: "acciones acciones-fila" }, boton("Editar", () => guardar(u)), boton("Cambiar rol", () => cambiarRol(u)),
        boton(u.activo ? "Desactivar" : "Activar", () => activar(u))),
    ])), paginar(paginacion, (pagina) => ctx.ir(ctx.ruta, { ...query, pagina }))), null, "panel-tabla"));
}
