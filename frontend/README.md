# Frontend de TaskFlow

Vite compila la interfaz HTML, CSS, Bootstrap 5, Bootstrap Icons y JavaScript Vanilla. Las vistas están separadas de los componentes y el cliente Fetch. SortableJS controla el arrastre y Express persiste los movimientos en PostgreSQL.

## Arranque local

Prepara las variables de PostgreSQL, ejecuta las migraciones y configura una cuenta de TaskFlow siguiendo el [arranque del backend](../backend/README.md). Desde la raíz, ejecuta cada proceso de desarrollo en una terminal.

```powershell
npm.cmd --prefix frontend ci --ignore-scripts
npm.cmd --prefix backend run dev
npm.cmd --prefix frontend run dev
```

Abre `http://127.0.0.1:5173`. Vite redirige `/api` a `http://127.0.0.1:3000`. Si Express usa otro puerto, configura `TASKFLOW_API_URL` en el proceso Vite y registra el origen exacto del navegador en `CORS_ORIGINS` del backend si cambia el puerto público.

`npm.cmd --prefix frontend run build` genera `frontend/dist/`. Para revisar esa compilación con `npm.cmd --prefix frontend run preview`, autoriza `http://127.0.0.1:4173` en el backend. Al servir los archivos en otro servidor, reenvía `/api` a Express desde el mismo origen y aplica las cabeceras de documento de [Vite](vite.config.js). [Configuración de proxy de Vite](https://vite.dev/config/server-options.html#server-proxy).

## Sesión, tablero y pruebas

- TaskFlow mantiene el JWT en memoria. Una recarga exige autenticarse otra vez y abre la ruta solicitada. El cierre de sesión se confirma con Express y revoca la sesión.
- Cada arrastre envía el estado, la versión y, si corresponde, la posición. Ante un conflicto se devuelve la tarjeta a su sitio y la interfaz permite recargar el tablero. Cada tarjeta activa también permite cambiar de estado desde un formulario. [SortableJS](https://github.com/SortableJS/Sortable).
- `npm.cmd --prefix frontend test` ejecuta las unidades Vitest de Fetch y del contrato de servidor. `./database/pruebas/ejecutar-aislado.ps1 -Suite ui` compila y ejecuta Playwright sobre Express y PostgreSQL aislados. Guarda la evidencia por navegador en `output/playwright/fase9`. [Pruebas reproducibles](tests/navegador.mjs).

Inicio muestra seis indicadores con filtros y tres gráficos Chart.js, además de avance, próximos vencimientos y actividad. El área Reportes permite consultar la vista previa y descargar PDF o Excel según el ámbito autorizado. El menú de cuenta ofrece tema oscuro o claro. [Fórmulas y reportes](../docs/ESTADISTICAS_REPORTES.md).
