# Arquitectura B de TaskFlow

![Diagrama de arquitectura de TaskFlow](entrega/diagramas/arquitectura-general.svg)

[Editable de diagrams.net](entrega/diagramas/arquitectura.drawio) · [Componentes](entrega/diagramas/componentes-capas.svg) · [Autenticación](entrega/diagramas/autenticacion.svg) · [Cambio de estado](entrega/diagramas/cambio-estado.svg).

## Componentes

| Componente | Responsabilidad | Límite |
|---|---|---|
| Frontend Vite | Vistas y componentes en HTML/CSS/JavaScript Vanilla. Bootstrap 5, Chart.js, interacción Kanban y cliente Fetch. | Envía solicitudes HTTP y renderiza datos. El navegador no tiene acceso a PostgreSQL ni decide permisos efectivos. |
| Routes | Define rutas versionadas y encadena middleware y controlador. | Mantiene el mapeo HTTP sin consultas ni reglas de dominio. |
| Middlewares | Identificación de petición, límite de tamaño y tasa, autenticación de sesión JWT, validación de entrada, permisos generales y manejo centralizado de errores. | Recibe datos sin confianza. La decisión por recurso se confirma en el servicio con el ámbito cargado. |
| Controllers | Convierte entradas validadas en llamadas a servicios y emite respuestas HTTP, JSON o binarios. | Traduce resultados y estados HTTP. |
| Services | Reglas de negocio, autorización por proyecto y operación, transacciones, métricas, reportes y auditoría. | Coordina modelos y pasa el mismo cliente pg a cada operación transaccional. |
| Models | Consultas parametrizadas, mapeo de filas y acceso al pool de node-postgres. | Aplica ámbito en filtros y relaciones. Los identificadores SQL de ordenación salen de una lista cerrada. |
| PostgreSQL | Integridad relacional, cuentas, sesiones, proyectos, permisos de pertenencia, tareas, historial y consultas agregadas. | La aplicación usa una cuenta de acceso restringida. [Esquema definitivo](entrega/DICCIONARIO.md). |

## Flujo de una petición

1. La vista llama a Fetch mediante un cliente compartido. Vite reenvía `/api` al backend en desarrollo. La entrega propuesta sirve el frontend compilado y la API bajo el mismo origen.
2. Express asigna un identificador de petición, autentica cuando corresponde y valida parámetros, filtros y cuerpo. El middleware de errores convierte las excepciones en respuestas [Problem Details](API_REST.md#errores).
3. El controlador llama al servicio. Este consulta la sesión y el ámbito autorizado mediante los modelos. En una mutación sensible revalida el estado protegido por la misma transacción antes de escribir.
4. El modelo ejecuta SQL parametrizado con pg. El servicio confirma los cambios y su registro de auditoría en la misma transacción y libera el cliente en todo caso.
5. Express devuelve JSON o el archivo de reporte. La vista usa el resultado confirmado por el servidor. Postman comprueba el mismo contrato HTTP.

## Dependencias y configuración

| Área | Base verificada |
|---|---|
| Runtime y DB | Node.js 24.22.3 LTS, npm 11.19.1, PostgreSQL 18.7 |
| Backend | Express 5.3.0, pg 8.23.1, jsonwebtoken 9.0.3, bcrypt 6.0.0, PDFKit 0.21.0 y ExcelJS 4.4.0. Node.js carga el archivo de entorno local. |
| Interfaz | Vite 8.4.0, Bootstrap 5.3.9, Chart.js 4.6.2, Fetch nativo y SortableJS 1.15.7 para el arrastre de tarjetas. |
| Calidad y colaboración | Vitest 5.1.2, Supertest 7.3.2, Playwright 1.65.1, Git 2.56.1.windows.1, Postman Desktop 12.39.1, GitHub |
| Seguridad | Helmet 8.3.0, CORS 2.8.6, express-validator 7.3.2 y express-rate-limit 8.7.5. La corrección transitiva de ExcelJS fija uuid 11.1.1. |

[Versiones y configuración](entrega/03-manual-tecnico.md).

Definir `NODE_ENV`, `HOST`, `PORT`, `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` y `JWT_SECRET` en el backend. Documentar valores no confidenciales en `.env.example`. Los secretos no se pasan a Vite. Si se habilita un origen distinto al del frontend, la API autoriza explícitamente los orígenes requeridos.

## Ejecución reproducible

| Acción | Ejecución definida | Precondición |
|---|---|---|
| Instalar | `./scripts/taskflow.ps1 instalar` ejecuta `npm ci --ignore-scripts` en backend y frontend | Dos manifiestos y dos lockfiles concordantes. Se omite el gancho de configuración global de Postman CLI. |
| Desarrollo | `./scripts/taskflow.ps1 desarrollo -Componente backend` y la misma orden para frontend, en terminales separadas | Scripts `dev` que escuchan en los puertos 3000 y 5173. Vite usa proxy y puerto estricto. |
| Pruebas | `./scripts/taskflow.ps1 pruebas` ejecuta `npm test` en ambos paquetes. `./database/pruebas/ejecutar-aislado.ps1 -Suite ui` verifica el navegador. | Scripts `test`, configuración de prueba aislada y base de prueba para integración |
| Compilar | `./scripts/taskflow.ps1 compilar` ejecuta `npm run build` en frontend | Vite genera `frontend/dist/`. Node ejecuta el backend ESM. |

Se conservan dos `package-lock.json` y se revisan juntos con los cambios de dependencias. El ejecutor del proyecto se limita a dependencias locales y scripts npm.
