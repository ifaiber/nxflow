# Arquitectura v0.4.0

NXFlow Desktop y NXFlow CLI son consumidores de un modelo de workspace compartido, con módulos ESM. El motor HTTP/flows de v0.1 se reutiliza; React/TypeScript todavía no se introducen para reducir el alcance de esta migración.

- `apps/desktop/main.js`: Electron, selector nativo de carpetas, IPC de persistencia y ejecución; preload limitado.
- `apps/cli/index.js`: CLI no interactivo, comandos de recursos y ejecuciones.
- `packages/workspace/index.js`: almacenamiento JSON, validación, revisión, locks, escritura atómica, preferencias globales y eliminación de valores secretos antes de persistir.
- `public/core.js`: importador, variables, preparación de peticiones, grafo.
- `public/app.js`: editor visual, cliente HTTP, panel de configuración y actualización de archivos.
- `src/server.js`: ejecución HTTP compartida y servidor estático local.
- `test/`: unitarias, integración HTTP, workspace/CLI y renderer simulado.

## Formato

`workspace.json` contiene schemaVersion (1), name, globals y activeEnv. Las carpetas collections, environments y flows tienen archivos JSON nombrados por ID. Los IDs deben ser únicos y alfanuméricos, guion o guion bajo. Una colección contiene items recursivos y variables; un entorno, variables; un flow, start, nodes, edges y layout (schemaVersion 3).

Los clientes leen un snapshot y revision SHA-256. Al guardar, verifican la revisión bajo un lock exclusivo. El guardado de cada archivo es atómico, no una transacción multiarchivo. Un editor externo debe usar el CLI preferentemente; la aplicación no modifica cambios externos detectados mientras existan cambios locales en conflicto.

La configuración global del usuario se guarda fuera del workspace, con lock independiente. En el futuro, SQLite puede almacenar historial local y cachés sin perder los archivos editables ni portabilidad.

## Roadmap

1. Ejecutar QA de instaladores nativos, completar traducción de diálogos y favoritos, mejorar conflictos y recuperación.
2. Debugger, ejecución HTTP paralela, esquema formal JSON y expansión del CLI.
3. Historial SQLite, versiones y acceso controlado del CLI al almacén seguro OS.
4. MCP server y permisos para agentes; después subflows, webhooks, scheduler y resume.
5. Protocolos gRPC, SOAP, WebSocket y OpenAPI.


## Modelo de Flow v3

`public/flow-model.js` contiene registro, esquema, puertos dinámicos, comandos de edición y validación. Nodes contiene id, name, type, properties; edges contiene id, kind (execution/data), from, port, to, toPort y path opcional. Layout almacena posiciones, sin influencia en la ejecución. No se leen ni migran esquemas anteriores. La lista, diagrama y CLI utilizan el mismo modelo.

`public/core.js` ejecuta un planificador secuencial por alcance: las señales activan bloques y los cables de datos definen dependencias; un bloque activado corre una vez por alcance cuando todos los datos estén disponibles. Fan-out permite múltiples destinos, y señales múltiples son OR. Done no corre mientras existan bloques activados pendientes. Si faltan dependencias, se informa el error; el grafo combinado de datos y ejecución no permite ciclos. Cada iteración de For Each tiene una tabla de puertos y resultados independiente; Results consolida las salidas. Los cables dependientes del cuerpo deben resolverse antes de iniciar un bucle no vacío. No hay ejecución HTTP paralela aún.

`apps/desktop/secrets.js` cifra valores secretos mediante SafeStorage, fuera de los archivos del workspace; el CLI no puede leer el vault todavía.

`src/evaluate.js` ejecuta scripts síncronos en instancias QuickJS WebAssembly con tiempo, memoria y stack acotados, sin puentes al host. Desktop utiliza IPC, el cliente web un endpoint local protegido y CLI el mismo módulo. No se comparte acceso a filesystem ni red desde el script.
