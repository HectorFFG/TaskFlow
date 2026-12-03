import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { api, abrirSesion, consulta, limpiarSesion, observarExpiracion, usuarioActual } from "../src/api/cliente.js";

const sesion = { accessToken: "temporal", usuario: { id: "prueba" }, expiraEnSegundos: 900 };
afterEach(() => {
  limpiarSesion();
  observarExpiracion(() => {});
  vi.restoreAllMocks();
});

test("los parámetros conservan falsos y ceros y codifican texto", () => {
  assert.equal(consulta({ buscar: "R&D", pagina: 0, activo: false, campo: "" }), "?buscar=R%26D&pagina=0&activo=false");
});

test("Fetch envía FormData sin fijar manualmente el límite multipart", async () => {
  abrirSesion(sesion);
  const datos = new FormData();
  datos.append("archivos", new Blob(["archivo de prueba"], { type: "text/plain" }), "prueba.txt");
  vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (_url, opciones) => {
    assert.equal(opciones.body, datos);
    assert.equal(opciones.headers["Content-Type"], undefined);
    assert.equal(opciones.headers.Authorization, "Bearer temporal");
    return Response.json({ datos: [] }, { status: 201 });
  });
  assert.deepEqual(await api("/adjuntos", { method: "POST", datos }), { datos: [] });
});

test("las mutaciones envían JSON y Bearer y aceptan 204", async () => {
  abrirSesion(sesion);
  vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (url, opciones) => {
    assert.equal(url, "/api/v1/privada");
    assert.equal(opciones.headers.Authorization, "Bearer temporal");
    assert.equal(opciones.headers["Content-Type"], "application/json");
    assert.equal(opciones.credentials, "omit");
    assert.deepEqual(JSON.parse(opciones.body), { activo: false });
    return new Response(null, { status: 204 });
  });
  assert.equal(await api("/privada", { method: "PATCH", datos: { activo: false } }), null);
});

test("401 protegido invalida la sesión y entrega un aviso", async () => {
  abrirSesion(sesion);
  let expirada = false;
  observarExpiracion(() => { expirada = true; });
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ codigo: "SESION_INVALIDA" }, { status: 401 }));
  await assert.rejects(api("/privada"), { estado: 401 });
  assert.equal(usuarioActual(), null);
  assert.equal(expirada, true);
});

test("validación y fallo de conexión llegan con estados diferenciados", async () => {
  const transporte = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({
    detail: "Revisa los campos.",
    errores: [{ campo: "nombre", mensaje: "Escribe un nombre." }],
  }, { status: 422 }));
  await assert.rejects(api("/proyectos"), { estado: 422, campos: [{ campo: "nombre", mensaje: "Escribe un nombre." }] });
  transporte.mockRejectedValueOnce(new TypeError("fallo"));
  await assert.rejects(api("/proyectos"), { estado: 0 });
});

test("una denegación por rol no revoca la sesión vigente", async () => {
  abrirSesion(sesion);
  vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(Response.json({ codigo: "ACCESO_DENEGADO" }, { status: 403 }));
  await assert.rejects(api("/privada"), { estado: 403 });
  assert.equal(usuarioActual().id, "prueba");
});

test("la descarga comprueba el tipo MIME antes de entregar el archivo", async () => {
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ datos: {} }))
    .mockResolvedValueOnce(new Response("archivo", { headers: { "Content-Type": "application/pdf" } }));
  await assert.rejects(api("/exportacion", { contenido: "application/pdf" }), { estado: 200 });
  const archivo = await api("/exportacion", { contenido: "application/pdf" });
  assert.equal(archivo.type, "application/pdf");
});
