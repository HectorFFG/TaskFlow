import assert from "node:assert/strict";
import { test } from "vitest";
import { esFecha, hoyLocal, isoDia, numeroDia, periodo, planificacion } from "../src/calendario-gantt.js";

test("interpreta el día de Tegucigalpa alrededor de la medianoche", () => {
  assert.equal(hoyLocal(new Date("2026-12-01T05:59:59Z")), "2026-11-30");
  assert.equal(hoyLocal(new Date("2026-12-01T06:00:00Z")), "2026-12-01");
});

test("rechaza fechas inexistentes y admite una fecha bisiesta", () => {
  assert.ok(esFecha("2028-02-29"));
  for (const iso of ["2026-02-29", "2026-04-31", "2026-2-01", "0000-01-01", undefined]) assert.ok(!esFecha(iso));
});

test("cuenta el último día de las tareas y deja incompletas las que carecen de un extremo", () => {
  const tarea = (fechaInicio, fechaVencimiento) => ({ fechaInicio, fechaVencimiento });
  assert.equal(planificacion(tarea("2028-02-29", "2028-02-29")).duracion, 1);
  assert.equal(planificacion(tarea("2028-02-28", "2028-03-01")).duracion, 3);
  assert.equal(planificacion(tarea("2026-12-31", "2027-01-01")).duracion, 2);
  assert.equal(planificacion(tarea(null, "2026-12-31")), null);
  assert.equal(planificacion(tarea("2026-12-31", null)), null);
});

test("navega sin saltos entre ventanas de días y semanas", () => {
  for (const escala of ["dias", "semanas"]) {
    const actual = periodo("2026-12-01", escala);
    assert.equal(periodo(isoDia(actual.siguiente), escala).desde, actual.hasta);
    assert.equal(periodo(isoDia(actual.anterior), escala).hasta, actual.desde);
  }
  assert.equal(isoDia(periodo("2026-12-01", "semanas").desde), "2026-11-23");
});

test("los meses tienen su duración real y respetan el rango de fechas HTML", () => {
  const febrero = periodo("2028-02-29", "meses");
  assert.equal(febrero.cortes[1] - febrero.desde, 29);
  assert.equal(febrero.cortes[2] - febrero.cortes[1], 31);
  assert.equal(periodo(isoDia(febrero.siguiente), "meses").desde, febrero.hasta);
  assert.equal(periodo("9999-12-31", "meses").hasta, numeroDia("9999-12-31") + 1);
  assert.equal(periodo("0001-01-01", "dias").desde, numeroDia("0001-01-01"));
});
