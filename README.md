# NXFlow

**API development & automation platform** — v0.1.0

Primer MVP local de un cliente de APIs y diseñador visual de automatizaciones. El repositorio no contiene credenciales ni servicios externos requeridos para arrancar.

## Ejecutar en Windows, macOS o Linux

Instala Node.js 22 o superior. Luego:

```bash
git clone https://github.com/ifaiber/nxflow.git
cd nxflow
npm start
```

Abre http://127.0.0.1:4317. No requiere instalar dependencias. El servidor solo escucha en loopback; no desplegarlo en Internet: está diseñado para ejecutar peticiones desde tu equipo, incluyendo redes privadas a las que tengas acceso.

```bash
npm test
```

## Funcionalidades
- Cliente HTTP/HTTPS: métodos comunes, URL, query, headers, JSON, texto/XML, formulario URL-encoded, respuesta, estado y duración; cancelación.
- Colecciones, peticiones guardadas y árbol de carpetas importadas.
- Importación JSON de Postman Collection v2.1, environments y globals. Incluye autenticación heredada (No Auth, Bearer, Basic y API Key), variables y cuerpos soportados. Scripts y formatos de autenticación/cuerpo no soportados generan advertencias; no ejecuta scripts importados.
- Entornos activos, variables de colección y globales.
- Flows visuales: Inicio, Request (referencia a colección + overrides JSON), Evaluate, Condition, Variables y Output. Arrastra bloques y conecta usando el selector Siguiente.
- Almacenamiento local en el navegador; importación/exportación de workspace.
- Motor de peticiones compartido por el cliente y los flows.

## Ejemplo de flow
1. Importa una colección y un entorno, o crea una petición.
2. Abre Flows, crea un flow y añade un bloque Request. Selecciona la petición guardada.
3. Añade Condition y escribe:
   ```json
   {"left":"{{blocks.request1.status}}","op":"eq","right":200}
   ```
4. Conecta la rama verdadera a Output con la expresión `"{{blocks.request1.body}}"` y ejecuta.
   El nombre del bloque debe coincidir con la referencia. El inspector permite configurar cada transición; los bloques recién añadidos se encadenan si el anterior no tiene siguiente.

## Variables
Precedencia sin prefijo: globales → colección → entorno → variables de flow. Los ámbitos explícitos son `global`, `collection`, `env`, `input`, `blocks` y `flow`. Usa `{{env.baseUrl}}` o `{{baseUrl}}`.
En un body JSON, coloca los placeholders entre comillas; una referencia que ocupa todo el valor conserva el tipo original (si el dato original es numérico, booleano, array u objeto).

Evaluate es una transformación declarativa JSON, NO un intérprete JS. Condition admite booleanos u objetos left/op/right (eq, ne, gt, gte, lt, lte, exists).

## Seguridad y límites
- Los valores de variables marcadas secretas se mantienen en memoria, no se persisten ni se exportan; deben volver a ingresarse después de recargar. No hay vault cifrado todavía.
- No introduzcas credenciales reales directamente en requests, headers, variables no secretas o bodies si no quieres que se guarden localmente. Los resultados de ejecución se muestran en memoria, pueden contener datos sensibles. Revisa cualquier exportación antes de compartirla.
- HTTPS conserva la validación TLS predeterminada. No hay cookies persistentes, redirecciones automáticas ni reintentos. 30 s de timeout, 2 MB de petición y 5 MB de respuesta. No usar como proxy remoto.
- No hay compatibilidad completa con Postman (scripts, OAuth2, archivos y multipart, ejemplos de respuesta, etc.). No hay ejecución paralela, bucles, gRPC, scheduler ni resume todavía.

Consulta [arquitectura](docs/ARCHITECTURE.md) y [changelog](CHANGELOG.md).
