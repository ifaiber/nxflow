# NXFlow — v0.6.2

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

Para pruebas o perfiles aislados, establece `NXFLOW_CONFIG_DIR`. El directorio .nxflow se reserva para metadatos futuros. Los últimos 30 resúmenes de ejecución se guardan en los archivos de los flows. No hay SQLite.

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

Los cambios del agente quedan guardados y aparecen en la interfaz. Usa IDs en lugar de nombres cuando estos sean ambiguos. Los flows se pueden importar o actualizar con un JSON de esquema 3 (exporta uno existente como referencia). No hay migración de esquemas anteriores: crea un workspace nuevo o respalda y retira los JSON antiguos de flows/ antes de abrir el workspace existente. Las colecciones, environments y secretos existentes no cambian de formato. No se ejecuta ninguna petición al crear/importar. `flow validate` revisa estructura y referencias; `request run --dry-run` resuelve parámetros sin enviar tráfico, `flow run --dry-run` solo valida el grafo.

## Cliente y flows

- HTTP/HTTPS, headers, query, JSON, XML/raw, form URL-encoded, autenticación Bearer, Basic y API Key.
- Importación Postman Collection v2.1, entornos y globals; scripts, OAuth2 y otros formatos no soportados generan advertencias.
- Bloques Start, Request (petición guardada, overrides y timeout), Evaluate, Condition, Set Variable, Get Variable, For Each, Merge, Output y Done.
- `{{variable}}`, `{{env.baseUrl}}`, `{{blocks.auth.body.token}}`, `{{input.amount}}`; las referencias exactas conservan tipo JSON.
- Condition admite booleanos u objetos left/op/right (eq, ne, gt, gte, lt, lte, exists). Evaluate admite JSON declarativo y JavaScript síncrono aislado en QuickJS (WASM), con límites de 1 s, 32 MB y sin APIs de Node, navegador o red.
- El cliente web legado se puede ejecutar con `npm run web`, separado del workspace de escritorio. Los flows anteriores al esquema 3 no se importan.

## Seguridad y concurrencia

- Cada archivo se escribe mediante reemplazo atómico. Un lock exclusivo y hash de revisión protegen las escrituras del CLI y el escritorio de sobrescrituras simultáneas. No es una transacción multiarchivo: evita editar directamente durante un guardado. Si queda un lock tras un cierre anormal, verifica que no exista un escritor antes de eliminarlo.
- Las variables marcadas secretas se guardan cifradas en la aplicación de escritorio, fuera del workspace, en `secrets/*.vault` dentro de la carpeta local de configuración (Windows: `%APPDATA%\NXFlow`). Se recuperan automáticamente al abrir el workspace con la misma cuenta del sistema y ruta. Electron safeStorage usa DPAPI en Windows, Keychain en macOS y un llavero de sistema en Linux (se rechaza el fallback inseguro). Los archivos del workspace conservan únicamente la marca de secreto y un valor vacío; el CLI independiente sigue recibiendo secretos por variables de proceso, por ejemplo `NXFLOW_SECRET_TOKEN`. No pasar valores secretos como argumentos ni guardar credenciales directamente en cuerpos/headers/auth. Los resultados de las APIs pueden contener información confidencial. El vault no protege contra aplicaciones maliciosas ejecutadas con la misma cuenta de Windows; no se sincroniza con Git ni se traslada automáticamente a otra ruta o equipo.
- Electron usa sandbox, aislamiento de contexto, IPC limitado y bloqueo de navegación externa. El servidor estático escucha solo en loopback; en escritorio no ofrece un endpoint HTTP de ejecución.
- El runner es para uso local autorizado, incluyendo servicios internos. No habilita redirecciones ni reintentos automáticamente. Timeout de 30 s por defecto (configurable por bloque hasta 120 s) y límite de respuesta 5 MB.
- Actualmente no hay MCP, SQLite, gRPC, ejecución HTTP paralela, scheduler de fechas ni compatibilidad completa con scripts Postman.

[Arquitectura](docs/ARCHITECTURE.md) · [Changelog](CHANGELOG.md)

## Flow Editor (0.4.0)

- Diagrama y lista utilizan el mismo inspector generado desde el registro de bloques. La lista permite buscar por nombre, tipo y propiedades, filtrar, seleccionar varios bloques del mismo tipo y aplicar cambios compatibles.
- Las conexiones se arrastran desde puertos de salida hacia entradas; también se crean o eliminan mediante el inspector en ambas vistas. Gris/verde continuo = señal de ejecución, azul discontinuo = dato. Los cables de datos activan bloques puros o de transformación sin disparador explícito; Request y Flow requieren señales de ejecución. La lista representa ramas y bucles, referencias a bloques compartidos y nodos desconectados. El orden visual no cambia la ejecución.
- Deshacer/Rehacer por sesión (50 cambios) y duplicación de bloques; una recarga externa invalida el historial local.
- Cada flow conserva un ID estable. Las referencias recomendadas son `{{blocks.<id>.body}}`; las referencias por nombre siguen disponibles, pero cambiar el nombre puede romperlas. Un cambio de nombre no reescribe automáticamente el JavaScript ni las expresiones antiguas.
- For Each ejecuta su puerto Each secuencialmente una vez por elemento. `{{iteration.item}}`, `{{iteration.index}}` y `{{iteration.parent}}` están disponibles dentro del bucle. Done se ejecuta una vez al terminar; la rama Each finaliza al quedar sin sucesores o alcanzar la región posterior al bucle. El bloque retorna un array con las últimas salidas de las iteraciones.
- Variables admite set, append, increment y delete. Merge realiza consolidación declarativa mediante una expresión; no es una barrera de ejecución paralela.
- JavaScript: `return blocks.auth.body.token;` (input, blocks, flow, env, global, collection e iteration son copias JSON). No se admiten módulos, APIs del host ni ejecución asíncrona; no ejecutar scripts de origen no confiable sin revisarlos. Los datos de contexto y resultados pueden contener credenciales.

```bash
nxflow flow block list Booking
nxflow flow block add Booking --type request --name Availability --after start
nxflow flow block update Booking Availability --property requestId --value <request-id>
nxflow flow block update Booking Availability --property timeout --value 5000
nxflow flow block connect Booking Availability --port done --to <block-id>
nxflow flow validate Booking
```

Para propiedades JSON de expresión, pasa su representación textual (por ejemplo `--value '{"a":1}'`); para número y objeto el CLI analiza JSON. Usa IDs para evitar referencias ambiguas.

Pruebas de extremo a extremo en [test/flows.integration.test.js](test/flows.integration.test.js), con servidor HTTP local y datos ficticios. No se realizan cobros o peticiones a APIs comerciales.


## Entradas de Evaluate y exportación

En Evaluate, añade una entrada, elige una salida de un bloque anterior o una variable, y asigna un alias. Por ejemplo `body = {{blocks.<id>.body}}` y `status = {{blocks.<id>.status}}`. En JavaScript puedes escribir `return { valid: status === 200, items: body.items };` o usar `inputs.body`. En modo JSON usa `{{inputs.body}}`. Las referencias exactas conservan el tipo y los literales JSON también están soportados. Las propiedades de salida detectadas en la última ejecución se muestran como opciones adicionales.

En exportación de workspace o entorno puedes elegir Sin secretos o Incluir secretos. Esta última incluye los valores secretos disponibles, incluidos los recuperados del almacén cifrado, en texto plano; no los guarda automáticamente en el workspace. El export de entorno usa el formato de variables de Postman y conserva la marca de secreto.

Las conexiones del diagrama se actualizan visualmente durante el arrastre; cambiar posiciones no modifica la ejecución.

## Puertos y dependencias (v3)

Cada flow tiene un Start y un Done. Start admite parámetros con valores por defecto (objeto JSON) que reciben sobrescrituras de la entrada de ejecución. Los cables de ejecución admiten fan-out; un bloque se activa como máximo una vez por alcance, aunque reciba varias señales. El planificador ejecuta secuencialmente los bloques activados con todos sus datos listos; si no puede avanzar, informa las dependencias faltantes. Las ramas inactivas no ejecutan solicitudes. Done espera a los bloques activados pendientes; debes conectar todas las rutas de terminación que quieras considerar exitosas. Si necesitas un valor final inequívoco para varias ramas, conecta el puerto Result de Done explícitamente.

Request detecta referencias en la URL, autenticación, body, headers y query; un cable hacia `var:<clave>` tiene prioridad durante esa petición sin modificar el environment. Done se emite al obtener respuesta HTTP, Success para 2xx y Fail para otros estados; un error de transporte solo se enruta por Fail si está conectado, y la cancelación detiene el flow. Evaluate acepta alias creados manualmente o arrastrando un cable a + Entrada. Las conexiones guardan un selector opcional de ruta (por ejemplo `access.token`) para extraer un campo; no se necesita un script para seleccionar objetos anidados.

For Each tiene puertos List, Item, Index, Results y Each/Done; los datos de un bloque interno no deben salir del bucle directamente. Usa Results o Set Variable para acumularlos. Los cables externos que alimentan el cuerpo de un bucle no vacío deben estar disponibles antes de que comience. Merge sigue siendo declarativo (entradas y expresión), no una barrera implícita. Los resultados de ejecución de bloques pueden contener información sensible, incluidos datos devueltos por servidores.

```bash
nxflow flow block ports Booking Auth
nxflow flow block update Booking Evaluate --property inputs --value '[{"name":"body","expression":"null"}]'
nxflow flow block connect Booking Auth --port done --to Evaluate
nxflow flow block connect Booking Auth --port body --to Evaluate --kind data --to-port input:body
nxflow flow block connect Booking Evaluate --port result --to Availability --kind data --to-port var:token --path token
nxflow flow connection list Booking
nxflow flow connection delete Booking <edge-id>
nxflow flow validate Booking
```

See [test/ports.test.js](test/ports.test.js) for integration examples.



## Flows portables y fuentes dinámicas (0.5.0)

- Las entradas de Evaluate, Condition y Flow aceptan un descriptor `source` además de las expresiones anteriores. Request usa `properties.sources` con las variables detectadas en URL, autenticación, cabeceras y cuerpo. Haz clic en un puerto de entrada para editar su origen directamente, o utiliza el inspector en la vista lista. Conectar una nueva entrada crea un Select.
- Select acepta el dato completo, rutas con puntos, índices como `items[0].id` y JSON Pointer (por ejemplo `/items/0/id`). Tras una ejecución, el selector ofrece las propiedades del resultado disponible. Las rutas inexistentes producen errores.
- String, Bool, Number, Null, Now, Date, Date & Time, List, Record, Template, Get Environment y Get Configuration comparten el mismo resolver. Date, Date & Time y Now devuelven milisegundos UTC; Date & Time exige zona horaria. List y Record admiten fuentes anidadas, editables en JSON.
- Create Variable crea una variable de ejecución con nombre e ID del bloque. Las referencias por ID sobreviven a un cambio de nombre. Get Variable inline puede fijar los valores externos al entrar en un bucle. Set Variable se mantiene como operación mutable.
- Los bloques de datos y transformación pueden activarse por datos si no tienen disparador de ejecución. Request y Flow requieren señales explícitas; no se ejecutan operaciones HTTP automáticamente por conectar una constante. Los bucles siguen usando Each y Done; Collect permite seleccionar el valor de cada iteración, y Results del bucle devuelve la lista ordenada.
- Flow llama a otro flow local por ID, con entradas vinculadas y la salida de Done. El motor valida subflows y rechaza referencias ausentes o recursivas antes de iniciar la ejecución. Por defecto se utiliza la versión actual; desde 0.6 puede fijarse un snapshot. Es posible crear y restaurar snapshots locales del diagrama; las configuraciones y escenarios vivos no se copian al snapshot.
- Configuraciones y escenarios se editan desde Configuraciones del Flow. Los valores secretos usan el vault del escritorio y nunca se escriben en archivos JSON del workspace. CLI recibe secretos a través de `NXFLOW_SECRET_<KEY>`. Los valores conocidos marcados como secretos se ocultan en los resultados del runner; no es una garantía de redacción de datos derivados o secretos no etiquetados.
- Display, Log, Assert, Delay y Repeat están disponibles. El inspector muestra los últimos resultados por bloque; escritorio persiste los últimos 30 resúmenes de ejecución (fecha, estado, duración, cantidad de eventos), sin cargas sensibles. El versionado del diagrama admite snapshots locales, además de Git. No hay aún compatibilidad con FQL, TypeScript de Postman ni sus APIs de tests.

### Paquetes .nxflow

`Exportar Flow` crea un archivo JSON autocontenido con extensión .nxflow (no ZIP). Incluye el grafo, subflows transitivos, peticiones utilizadas manteniendo sus carpetas y variables de colección, configuraciones, globals, entornos y escenarios. Las colecciones completas son opcionales. Environments se incluyen de forma conservadora para soportar referencias dinámicas; no es necesario que todos estén activos. El historial se excluye por defecto; Las versiones históricas no referenciadas no se exportan; desde 0.6 se incluyen las seleccionadas por bloques Flow. Importar agrega recursos, reutiliza los idénticos y combina colecciones parciales, sin reemplazar recursos en conflicto. Las referencias se validan antes de guardar; las peticiones nunca se ejecutan al importar.

Por defecto se omiten valores marcados como secretos. Si eliges exportarlos, el paquete completo se cifra con AES-256-GCM, PBKDF2-SHA256 (600000 iteraciones), salt y nonce aleatorios. La contraseña no se almacena. Las credenciales escritas directamente en peticiones no se pueden detectar de forma fiable: revisa antes de compartir paquetes sin cifrar. El vault de escritorio puede persistir valores importados; el CLI no tiene acceso al vault del sistema y no los persiste.

```bash
nxflow flow export Booking --file booking.nxflow
nxflow flow export Booking --file booking-full.nxflow --full-collections
nxflow flow import booking.nxflow --workspace D:/NuevoWorkspace
nxflow flow run Booking --scenario QA --env QA
```

Para un paquete cifrado, establece `NXFLOW_PACKAGE_PASSWORD` en el entorno del proceso y usa `--encrypted` al exportar. Los valores secretos para ejecución CLI se inyectan por variables de entorno. Los snapshots se crean con `nxflow flow snapshot create Booking v1` y se restauran con `nxflow flow snapshot restore Booking <snapshot-id>`. El archivo JSON anterior de flow individual sigue siendo importable; el escritor conserva schemaVersion 3 con campos aditivos.


## Motor de Flows (0.6.0)

- If conserva el comportamiento del antiguo bloque Condition (tipo interno `condition`). Condition múltiple (`switch`) evalúa casos ordenados: primera coincidencia o Default. Cada caso define `id`, `label` y `expression` (JSON con booleano o comparación, admite referencias).
- Join espera las entradas conectadas y devuelve un objeto con los aliases; el Merge anterior sigue transformando datos mediante su expresión. Las ramas siguen siendo secuenciales; Join no inicia peticiones ni espera ramas no conectadas.
- While evalúa su expresión antes de cada iteración y falla al exceder su límite si todavía se cumple; Break y Continue solo operan dentro de bucles, descartan el resultado de la iteración interrumpida y no afectan al bucle padre. Las ramas de bucle no se ejecutan en paralelo.
- Los bloques operativos admiten una ruta Error explícita con el puerto de datos Error details. Si no está conectada, el error detiene el flow. Request conserva el puerto Fail para errores HTTP/transporte; la cancelación nunca se convierte en recuperación.
- Start permite `parameterTypes`, por ejemplo `{"amount":{"type":"number","required":true}}`. El bloque Flow permite elegir el subflow, fijar un snapshot, vincular entradas, configuraciones del padre y salidas nombradas. Output define `outputName`; el padre recibe su puerto `output:<nombre>`. La interfaz propone entradas/salidas cuando seleccionas un hijo o snapshot; los contratos se editan desde el inspector y CLI. Tipos y entradas requeridas se validan al ejecutar; las configuraciones y escenarios del hijo mantienen sus valores vivos (no se fijan en un snapshot).
- Exportar paquetes incluye los snapshots referenciados y las peticiones/subflows utilizados por estos y por sus grafos vivos. El importador conserva snapshots existentes y rechaza versiones con el mismo ID pero contenido diferente. No se exportan snapshots no referenciados.
- Las referencias por nombre e ID de Create Variable se sincronizan al modificar o eliminar. El servidor local sirve todos los módulos del editor y las búsquedas de dependencias usan índices de grafo.
- Pendiente: ejecución HTTP paralela, reintentos explícitos con políticas de idempotencia, depuración y pruebas TypeScript/FQL. No se han validado visualmente las nuevas opciones en Windows.


## Editor gráfico (0.6.2)

- Clic o clic derecho sobre una zona libre del lienzo: menú de bloques y peticiones guardadas, con búsqueda. Los nuevos bloques se colocan en el punto elegido sin crear conexiones implícitas. Arrastrar sigue desplazando el lienzo. El botón + Bloque abre el mismo menú.
- Clic o clic derecho sobre un cable: Desconectar cable. También se puede seleccionar y pulsar Delete/Backspace; Undo restaura la conexión. Al quitar un cable de una variable de Request, el Select que dependía de ese cable se retira y vuelve a aplicarse el valor normal de la petición.
- HTTP Request ofrece selección de petición guardada desde el bloque, acceso al editor de la petición y retorno al flow. Las variables se configuran mediante orígenes de datos; timeout, overrides y conexiones permanecen en secciones desplegables. Los puertos adicionales se despliegan bajo demanda; los conectados siempre se muestran.
- Tema oscuro grafito y azul, tema claro con acento azul. Se mantiene el esquema v3 del workspace.
- Arrastra una salida a una zona libre del lienzo para crear un bloque compatible y conectarlo en una sola operación (Undo revierte ambas). Las entradas dinámicas de Evaluate se crean automáticamente.
- Request permite activación mediante Send (predeterminada) o al recibir datos de un bloque activo. Si Send está conectado, la señal tiene prioridad y el bloque espera todas sus entradas. Las peticiones aisladas no se ejecutan. Al arrastrar datos a una petición guardada con una sola variable, se crea el bloque en modo datos.
- Después de ejecutar, el icono de inspección en el encabezado permite ver los datos recibidos, elegir una salida real y crear un Select conectado desde una ruta JSON Pointer. Los valores marcados como secretos se redactan y las vistas previas permanecen en memoria.
- Al desvincular una entrada dinámica se retira el Select dependiente; al editar variables en una petición guardada se eliminan las conexiones correspondientes a variables que ya no existen en los diagramas actuales. Las versiones de diagramas congeladas no se modifican.
