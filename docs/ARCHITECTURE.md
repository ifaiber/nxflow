# Arquitectura v0.2.0

NXFlow Desktop y NXFlow CLI son consumidores de un modelo de workspace compartido, con módulos ESM. El motor HTTP/flows de v0.1 se reutiliza; React/TypeScript todavía no se introducen para reducir el alcance de esta migración.

- `apps/desktop/main.js`: Electron, selector nativo de carpetas, IPC de persistencia y ejecución; preload limitado.
- `apps/cli/index.js`: CLI no interactivo, comandos de recursos y ejecuciones.
- `packages/workspace/index.js`: almacenamiento JSON, validación, revisión, locks, escritura atómica, preferencias globales y eliminación de valores secretos antes de persistir.
- `public/core.js`: importador, variables, preparación de peticiones, grafo.
- `public/app.js`: editor visual, cliente HTTP, panel de configuración y actualización de archivos.
- `src/server.js`: ejecución HTTP compartida y servidor estático local.
- `test/`: unitarias, integración HTTP, workspace/CLI y renderer simulado.

## Formato

`workspace.json` contiene schemaVersion (1), name, globals y activeEnv. Las carpetas collections, environments y flows tienen archivos JSON nombrados por ID. Los IDs deben ser únicos y alfanuméricos, guion o guion bajo. Una colección contiene items recursivos y variables; un entorno, variables; un flow, start y nodes.

Los clientes leen un snapshot y revision SHA-256. Al guardar, verifican la revisión bajo un lock exclusivo. El guardado de cada archivo es atómico, no una transacción multiarchivo. Un editor externo debe usar el CLI preferentemente; la aplicación no modifica cambios externos detectados mientras existan cambios locales en conflicto.

La configuración global del usuario se guarda fuera del workspace, con lock independiente. En el futuro, SQLite puede almacenar historial local y cachés sin perder los archivos editables ni portabilidad.

## Roadmap

1. Ejecutar QA de instaladores nativos, completar traducción de diálogos y favoritos, mejorar conflictos y recuperación.
2. CLI extendido, esquema formal JSON, registro de bloques y debugger.
3. Almacén seguro OS, historial SQLite, versiones y secretos referenciables por ID.
4. MCP server y permisos para agentes; después subflows, webhooks, scheduler y resume.
5. Protocolos gRPC, SOAP, WebSocket y OpenAPI.
