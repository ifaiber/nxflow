# Arquitectura inicial

La primera versión usa Node.js 22+ y JavaScript ESM sin dependencias externas para facilitar instalación local. Esta decisión es provisional; no obliga a usar Node en futuras versiones.

- public/core.js: modelo, importador, resolución de variables, preparación de peticiones y ejecución de grafo.
- public/app.js: interfaz de usuario y persistencia local.
- src/server.js: ejecutor HTTP y servidor local.
- test/: pruebas unitarias e integración HTTP real contra un servicio local.

El editor almacena los nodos por ID, sus nombres únicos para referencias de salida y las conexiones por next/otherwise. El ejecutor recorre el grafo secuencialmente y rechaza ciclos. Las peticiones son referenciadas por ID para no duplicar su configuración; overrides reemplaza propiedades de primer nivel sin modificar la petición guardada.

## Roadmap
1. Mayor cobertura de formatos Postman, editor avanzado, carpetas editables, variables tipadas y tests HTTP.
2. Registro extensible de bloques, JavaScript aislado, foreach, parallel, merge, retry, debugger.
3. Vault seguro, versionado, almacenamiento duradero, historial y gestión de permisos.
4. Workers, API de ejecución, webhooks, scheduler, resume, subflows y CLI.
5. gRPC, SOAP, WebSocket, OpenAPI, integración Git y MCP.

Antes de habilitar ejecución remota, añadir autenticación, autorización por destino, protección SSRF y políticas de red, aislamiento de scripts, auditoría y límites por usuario. El MVP solo se ejecuta localmente.
