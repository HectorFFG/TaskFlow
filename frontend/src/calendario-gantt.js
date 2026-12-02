const msDia = 86_400_000;
const formatoHoy = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Tegucigalpa", year: "numeric", month: "2-digit", day: "2-digit",
});

export const escalas = { dias: "Días", semanas: "Semanas", meses: "Meses" };
export const hoyLocal = (ahora = new Date()) => formatoHoy.format(ahora);
export const numeroDia = (iso) => Date.parse(iso + "T00:00:00Z") / msDia;
export const aFecha = (dia) => new Date(dia * msDia);
export const isoDia = (dia) => aFecha(dia).toISOString().slice(0, 10);

export function esFecha(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso < "0001-01-01") return false;
  const dia = numeroDia(iso);
  return Number.isInteger(dia) && isoDia(dia) === iso;
}

const minimo = numeroDia("0001-01-01");
const maximo = numeroDia("9999-12-31");
const limitar = (dia) => Math.min(maximo, Math.max(minimo, dia));

function inicioMes(dia, avance = 0) {
  const fecha = aFecha(dia);
  return fecha.setUTCMonth(fecha.getUTCMonth() + avance, 1) / msDia;
}

export function periodo(iso, escala) {
  const dia = numeroDia(iso);
  if (escala === "meses") {
    const desde = inicioMes(dia);
    const fin = inicioMes(desde, 8);
    return {
      desde, hasta: Math.min(fin, maximo + 1),
      anterior: limitar(inicioMes(desde, -8)), siguiente: limitar(fin),
      cortes: Array.from({ length: 9 }, (_, i) => Math.min(inicioMes(desde, i), maximo + 1)),
    };
  }
  const semanal = escala === "semanas";
  const cantidad = semanal ? 8 : 14;
  const paso = semanal ? 7 : 1;
  const desde = limitar(semanal ? dia - (aFecha(dia).getUTCDay() + 6) % 7 - 7 : dia - 2);
  const hasta = desde + cantidad * paso;
  return {
    desde, hasta: Math.min(hasta, maximo + 1),
    anterior: limitar(dia - cantidad * paso), siguiente: limitar(dia + cantidad * paso),
    cortes: Array.from({ length: cantidad + 1 }, (_, i) => Math.min(maximo + 1, desde + i * paso)),
  };
}

export function planificacion(tarea) {
  if (!tarea.fechaInicio || !tarea.fechaVencimiento) return null;
  const desde = numeroDia(tarea.fechaInicio);
  const hasta = numeroDia(tarea.fechaVencimiento) + 1;
  return { desde, hasta, duracion: hasta - desde };
}
