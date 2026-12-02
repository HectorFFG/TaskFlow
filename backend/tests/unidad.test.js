import { randomBytes } from "node:crypto";
import { cargarConfiguracion } from "../src/config/entorno.js";
import { comprobarHuella } from "../src/services/estadisticas.js";
import { claveValida } from "../src/validators/usuarios.js";

const ambiente = { JWT_SECRET: randomBytes(32).toString("hex") };

describe("configuración de la API", () => {
  test("usa loopback, un secreto binario y puertos locales por defecto", () => {
    const config = cargarConfiguracion(ambiente);
    expect(config.host).toBe("127.0.0.1");
    expect(config.puerto).toBe(3000);
    expect(config.jwt.secreto).toHaveLength(32);
    expect(config.origenes).toContain("http://127.0.0.1:5173");
  });

  test.each(["0", "65536", "abc"])("rechaza el puerto %s", (PORT) => {
    expect(() => cargarConfiguracion({ ...ambiente, PORT })).toThrow(/PORT/);
  });

  test("rechaza un secreto inválido sin repetir el valor", () => {
    const secreto = "valor-invalido-prueba";
    try {
      cargarConfiguracion({ JWT_SECRET: secreto });
      expect.unreachable();
    } catch (error) {
      expect(error.message).toMatch(/JWT_SECRET/);
      expect(error.message).not.toContain(secreto);
    }
  });

  test.each(["*", "archivo", "http://127.0.0.1:5173/ruta"])("exige un origen exacto en CORS para %s", (CORS_ORIGINS) => {
    expect(() => cargarConfiguracion({ ...ambiente, CORS_ORIGINS })).toThrow(/CORS_ORIGINS/);
  });
});

test("la contraseña respeta el límite de bytes de bcrypt", () => {
  expect(claveValida("á".repeat(36))).toBe(true);
  expect(claveValida("á".repeat(37))).toBe(false);
  expect(claveValida("a".repeat(11))).toBe(false);
});

test("la huella de un reporte detecta cambios de datos", () => {
  expect(() => comprobarHuella(undefined, "actual")).not.toThrow();
  expect(() => comprobarHuella("actual", "actual")).not.toThrow();
  expect(() => comprobarHuella("previa", "actual")).toThrow(expect.objectContaining({ estado: 409, codigo: "REPORTE_ACTUALIZADO" }));
});
