# Changelog

## 0.6.2
- Arrastrar una salida a un espacio libre crea un bloque compatible con conexión y Undo atómico.
- HTTP Request puede activarse al recibir datos; Send explícito tiene prioridad y las peticiones aisladas no se ejecutan.
- Inspección de entradas y salidas por puerto con extracción visual de campos a Select, rutas JSON Pointer y redacción de secretos.
- Limpieza de Select desvinculados y puertos de variables obsoletos al editar peticiones compartidas.
- Pruebas de editor, motor y paquetes con dependencias.

## 0.6.1
- Menú de inserción contextual con búsqueda y colocación libre. Selección/desconexión de cables desde el lienzo y Undo.
- Request compacto con selección de peticiones, orígenes de variables, edición de petición con retorno y puertos avanzados desplegables.
- Paleta azul y gris grafito; tema claro azul.
- Pruebas automatizadas de interacción y regresión.

## 0.6.0
- Auditoría en tres pasadas: carga de módulos del escritorio, alias estables de variables, validación de snapshots y dependencias de exportación.
- Motor: If, Condition múltiple, Join, While, Break, Continue y rutas Error explícitas.
- Subflows con contratos de entrada, configuraciones del padre, salidas nombradas y snapshots fijados; paquetes incluyen versiones referenciadas.
- Optimización de detección de ciclos, alcance e índices de conexiones. Pruebas de regresión e integración.

## 0.5.0
- Fuentes tipadas, Select con rutas y exploración JSON, selector inline para entradas, variables por ID, configuración y escenarios por Flow.
- Bloques de datos, subflows locales, Repeat, Collect, Delay, Assert, Display, Log y activación por datos (HTTP explícito).
- Paquetes .nxflow selectivos con dependencias transitivas, importación con validación/conflictos, cifrado opcional, integración CLI y vault.
- Resúmenes de ejecución persistentes, inspección de salidas y pruebas integrales con HTTP real.
- Se mantiene el esquema v3 de forma aditiva.

### Rediseño del editor
- Editor visual centrado en el lienzo: paleta buscable, peticiones guardadas, tarjetas con vistas previas y origen de las variables sin mostrar sus valores.
- Zoom, desplazamiento con arrastre, paneles plegables y bandeja de entrada/resultados.
- Se mantiene el esquema v3 y el motor compartido con la CLI.

## 0.4.0
- Nuevo esquema v3 sin compatibilidad ni migración de Flows antiguos.
- Start y Done explícitos; señales de ejecución y cables de datos con puertos y selección de rutas.
- Planificador por dependencias y ramas con fan-out, bucles aislados y manejo de errores.
- Editor con arrastre de puertos, entradas dinámicas de Request/Evaluate, conexiones editables en lista y CLI.
- Pruebas integrales de HTTP, dependencias, CLI y arrastre de puertos.

## 0.3.2
- Almacén local cifrado de secretos mediante Electron safeStorage, separado del workspace.
- Recuperación automática al abrir, persistencia de ediciones y eliminación de valores, sin fallback a texto plano.
- Pruebas de aislamiento, conflictos, restauración, exportación y renderer.

## 0.3.1
- Exportación de workspace o entorno con inclusión explícita de secretos de sesión.
- Conexiones del diagrama siguen los bloques en tiempo real durante el arrastre.
- Entradas dinámicas con alias en Evaluate y selección de fuentes de bloques/variables.
- Pruebas de exportación, entradas tipadas, arrastre y persistencia.

## 0.3.0
- Modelo de Flow v2 con nodos, propiedades, conexiones y layout separados; migración de v1.
- Diagrama y lista jerárquica sincronizados, inspector común, búsqueda, filtros, edición masiva, duplicación y Undo/Redo.
- Registro de bloques y comandos CLI para edición individual.
- For Each secuencial y anidado, Merge declarativo, operaciones sobre variables, Evaluate JavaScript aislado y timeout configurable.
- Pruebas integrales HTTP, CLI, migración, errores, cancelación y renderer simulado.

## 0.2.0
- NXFlow Desktop con Electron y selección nativa de carpeta para workspaces.
- Persistencia de colecciones, entornos y flows en JSON independientes; revisión y lock.
- Configuración global persistente de idioma, tema, workspace activo y recientes.
- CLI no interactivo compartido con el editor; importación, creación, modificación, validación y ejecución.
- Actualización desde disco para cambios hechos por agentes y empaquetado Windows mediante CI.
- Pruebas de workspace, CLI y renderer simulado.

## 0.1.0
- Cliente HTTP con colecciones y variables.
- Importación Postman Collection, Environment y Globals.
- Editor visual de automatizaciones y motor secuencial con bifurcaciones.
- Runner local, almacenamiento de workspace y exportación.
- Pruebas del núcleo y del servidor HTTP.

