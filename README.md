# NXFlow — v0.2.0

API development & automation platform: aplicación de escritorio, cliente HTTP, colecciones, entornos, editor visual de flows y CLI para personas y agentes.

## Arranque

Requiere Node.js 22+ y Git para ejecutar desde el código fuente.

```bash
git clone https://github.com/ifaiber/nxflow.git
cd nxflow
npm ci
npm start
```

NXFlow abre una ventana de escritorio Electron. Elige **Nuevo workspace**, selecciona la carpeta y dale un nombre. También puedes abrir una carpeta que ya contenga un workspace. No necesitas una cuenta ni una base de datos remota.

```bash
npm run check
npm run dist -- --win
```

El último comando genera un instalador NSIS y una versión portable para Windows en `dist/` (ejecutar preferentemente en Windows). GitHub Actions también intenta compilar estos artefactos después de las pruebas. El repositorio incluye la configuración de empaquetado, no ejecutables comprometidos en Git.

## Workspace compartido

El usuario decide la ruta exacta. Ejemplo: `D:\\Integraciones\\NXFlow`.

```text
D:\Integraciones\NXFlow/
├── workspace.json
├── collections/
│   └── <collection-id>.json
├── environments/
│   └── <environment-id>.json
├── flows/
│   └── <flow-id>.json
└── .nxflow/
```

Los nombres de archivo corresponden a los identificadores inmutables de los recursos. Cada colección contiene sus peticiones y carpetas. El manifiesto contiene nombre, variables globales y entorno activo. Puede versionarse en Git. La aplicación detecta cambios externos cada dos segundos cuando está inactiva y no hay cambios pendientes.

La configuración global (idioma español/inglés, tema oscuro/claro/sistema, workspace activo y recientes) vive en un **settings.json** separado, en:
- Windows: `%APPDATA%\NXFlow\settings.json`.
- macOS: `~/Library/Application Support/NXFlow/settings.json`.
- Linux: `${XDG_CONFIG_HOME:-~/.config}/nxflow/settings.json`.

Para pruebas o perfiles aislados, establece `NXFLOW_CONFIG_DIR`. El directorio .nxflow se reserva para metadatos/historial futuros; no hay SQLite ni historial persistente en esta versión.

## CLI

Desde el repositorio:

```bash
npm link
nxflow --help
nxflow workspace create "D:/Integraciones/NXFlow" "Integraciones"
nxflow collection import travelport.postman_collection.json
nxflow env import qa.postman_environment.json
nxflow env use QA
nxflow request list --json
nxflow request run "Availability" --env QA --dry-run
nxflow flow list
nxflow config set language en
```

También puedes utilizar `npm run cli -- <comando>` sin instalar el comando global. El instalador gráfico no registra automáticamente el CLI en PATH. Los comandos de recursos aceptan `--workspace <ruta>`, así un agente puede trabajar sobre una carpeta específica sin cambiar el workspace activo. Las salidas de comandos son JSON excepto la ayuda. Los errores producen código de salida distinto de cero.

### Crear una petición desde un agente

Crea un archivo `request.json`:

```json
{
  "name": "Availability",
  "method": "POST",
  "url": "{{baseUrl}}/air/availability",
  "bodyType": "json",
  "body": "{\"origin\":\"BOG\",\"destination\":\"MAD\"}",
  "auth": {"type":"bearer","token":"{{token}}"}
}
```

```bash
nxflow collection create "Travelport"
nxflow request create "Travelport" --file request.json
nxflow request list
nxflow flow create "Booking"
nxflow flow validate "Booking"
```

Los cambios del agente quedan guardados y aparecen en la interfaz. Usa IDs en lugar de nombres cuando estos sean ambiguos. Los flows se pueden importar o actualizar con un JSON que contenga `id`, `name`, `start` y `nodes` (exporta uno existente como referencia). No se ejecuta ninguna petición al crear/importar. `flow validate` revisa estructura y referencias; `request run --dry-run` resuelve parámetros sin enviar tráfico, `flow run --dry-run` solo valida el grafo.

## Cliente y flows

- HTTP/HTTPS, headers, query, JSON, XML/raw, form URL-encoded, autenticación Bearer, Basic y API Key.
- Importación Postman Collection v2.1, entornos y globals; scripts, OAuth2 y otros formatos no soportados generan advertencias.
- Bloques Start, Request (petición guardada y overrides), Evaluate, Condition, Variables y Output.
- `{{variable}}`, `{{env.baseUrl}}`, `{{blocks.auth.body.token}}`, `{{input.amount}}`; las referencias exactas conservan tipo JSON.
- Condition admite booleanos u objetos left/op/right (eq, ne, gt, gte, lt, lte, exists). Evaluate es declarativo, no ejecuta JavaScript.
- El cliente web legado se puede ejecutar con `npm run web`, separado del workspace de escritorio. Para migrar datos antiguos, exporta su workspace e impórtalo en el nuevo.

## Seguridad y concurrencia

- Cada archivo se escribe mediante reemplazo atómico. Un lock exclusivo y hash de revisión protegen las escrituras del CLI y el escritorio de sobrescrituras simultáneas. No es una transacción multiarchivo: evita editar directamente durante un guardado. Si queda un lock tras un cierre anormal, verifica que no exista un escritor antes de eliminarlo.
- Las variables marcadas secretas no se guardan en disco. En la GUI se introducen durante la sesión; el CLI las recibe por variables de proceso, por ejemplo `NXFLOW_SECRET_TOKEN` para una variable llamada `token`. No pasar valores secretos como argumentos ni guardar credenciales directamente en cuerpos/headers/auth. Los secretos aún no tienen vault persistente; las respuestas de las APIs pueden contener información confidencial.
- Electron usa sandbox, aislamiento de contexto, IPC limitado y bloqueo de navegación externa. El servidor estático escucha solo en loopback; en escritorio no ofrece un endpoint HTTP de ejecución.
- El runner es para uso local autorizado, incluyendo servicios internos. No habilita redirecciones ni reintentos automáticamente. Timeout de 30 s y límite de respuesta 5 MB.
- Actualmente no hay MCP, SQLite, gRPC, subflows, ejecución paralela, scheduler, vault cifrado ni compatibilidad completa con scripts Postman.

[Arquitectura](docs/ARCHITECTURE.md) · [Changelog](CHANGELOG.md)
