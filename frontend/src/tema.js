const clave = "taskflow.tema";

function aplicar(tema) {
  document.documentElement.dataset.bsTheme = tema;
  document.querySelector('meta[name="theme-color"]').content = tema === "light" ? "#f2f5fa" : "#0b1120";
}

export function activarTemaGuardado() {
  try {
    aplicar(localStorage.getItem(clave) === "light" ? "light" : "dark");
  } catch {
    aplicar("dark");
  }
}

export function etiquetaTema() {
  return document.documentElement.dataset.bsTheme === "light" ? "Usar tema oscuro" : "Usar tema claro";
}

export function cambiarTema() {
  const tema = document.documentElement.dataset.bsTheme === "light" ? "dark" : "light";
  aplicar(tema);
  try { localStorage.setItem(clave, tema); } catch { /* La preferencia sigue activa en esta página. */ }
  window.dispatchEvent(new Event("taskflow:recargar"));
}
