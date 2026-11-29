# Reporte de cambios: frontend React conectado a la API del equipo

**Comparación:** la versión más reciente en GitHub, `origin/feat/migracion-nuevo-frontend` (`3de63`), contra la rama local `feat/frontend-react` (`45f77` más los cambios sin commit). `main` en GitHub está un commit atrás, en `fb59d`.
**Fecha:** 29 de noviembre de 2026. Con `git fetch` se confirmó que GitHub no tiene commits nuevos desde `3de63`.
**Estado:** 4 commits locales, sin subir a GitHub, más los cambios de la sección 5 (correcciones e integración de la rama `mejoras-react` del borrador), que aún no están en un commit. `npm run check` y `dotnet build` pasan.

## Resumen

1. **El proyecto se puede ejecutar en un equipo nuevo.** `bin/` y `obj/` ya no se versionan. Sin SMTP en desarrollo, el código OTP se escribe en el log de la API.
2. **El frontend del borrador React reemplaza al de GitHub y habla con la API del equipo** mediante un adaptador. La API, `kong.yml` y la base de datos no cambiaron.
3. **Se agregaron el alta de socios Club y el límite de sabores de palomitas por tamaño.**
4. **Se quitó el código duplicado:** el borrador traía un contrato de API propio que el backend no usa (unas 2,800 líneas). El simulador sin backend ahora imita la API del equipo.
5. **Se corrigió un fallo que rompía el comprobante:** el QR de la API no cabía en el generador local.
6. **Ya se ven todas las películas y funciones:** la barra de fechas llega hasta la última función que vende la API, no solo 14 días.
7. **Los productos de dulcería muestran su imagen.**
8. **Se integraron las mejoras de la rama `mejoras-react` del borrador:** logotipo y pantalla de carga nuevos, dulcería por secciones y un Club con puntos conectado a la API (tarjeta, nivel, saldo, movimientos y pago con puntos).

```
main (fb59d)                                         ← GitHub
 └── feat/migracion-nuevo-frontend (3de63)           ← GitHub, versión comparada
      ├── fix/ejecucion-local (df3b1) ─────────┐
      └── feat/frontend-react (64dc2) ── merge 1138e ── 45f77 ── (sin commit)  ← rama local
```

La rama se llamaba `feat/frontend-borrador`; se renombró a `feat/frontend-react`. Por eso el mensaje del merge `1138e` conserva el nombre anterior.

## Diferencias con GitHub

### En números

| Alcance | Archivos | Líneas |
|---|---|---|
| Todo lo que está en commits (`3de63..45f77`) | 566 | +13,051 / −9,487 |
| `bin/` y `obj/`, que dejan de versionarse | 334 eliminados | −6,319 |
| `frontend/package-lock.json` | 1 | +2,142 / −1,137 |
| **Resto, en commits** | **231** | **+10,909 / −2,031** |
| **Resto, con los cambios sin commit** | **232** | **+11,529 / −2,046** |

- Con los cambios sin commit, de esos 232 archivos 151 son nuevos, 62 se eliminaron, 10 se movieron y 9 se modificaron. (`BrandMark.module.css` ya no cuenta como movido: con el logotipo nuevo cambió demasiado.)
- Además hay 14 archivos nuevos que Git aún no sigue:
  - tres pruebas (124 líneas);
  - la pantalla de carga y el logotipo animado (`Splash`, `CineLoader`) y el logotipo en `src/assets` (197 líneas);
  - `public/favicon.svg` y la carpeta `frontend/logo/` (4 archivos);
  - `docs/contexto-agentes-ia.md` y este reporte.

### Por área

Cifras contra `3de63` con los cambios sin commit, sin contar `bin/`, `obj/` ni `package-lock.json`.

| Área | Archivos | Líneas | Qué cambia |
|---|---|---|---|
| Backend | 2 | +23 / −1 | `Program.cs` usa `CorreoOtpDesarrollo` solo en `Development` y sin `Smtp:Host`; la clase nueva escribe el código OTP en el log. Ningún otro archivo de la API. |
| Raíz | 2 | +23 / −5 | `.gitignore` nuevo. En el `README.md`: aviso de la rama, Node.js 24, `config.json` en lugar de `.env` y `npm run check`. |
| `docs/` | 2 | +280 / −0 | `integracion-frontend-borrador.md` y `reporte-revision-integracion.md`. Los dos archivos sin seguimiento no cuentan aquí. |
| Configuración del frontend | 24 | +984 / −56 | Dockerfile, nginx, `public/config.json`, ESLint, tsconfig, Vite, `.nvmrc`, README y documentos del borrador. |
| `frontend/src` | 202 | +10,219 / −1,984 | Se reemplaza el código de las pantallas (detalle abajo). |

**Tamaño de `frontend/src`:** en GitHub, 73 archivos y 2,479 líneas. En la rama local, con los archivos sin seguimiento, 149 archivos y 11,035 líneas, de las cuales 1,020 son pruebas. La diferencia viene de más pantallas, pruebas, diseño responsivo y el adaptador.

### Qué se quitó del frontend de GitHub

- **Carpetas de pantallas y lógica:**
  - `pages/` (15 archivos);
  - `hooks/` (16);
  - `services/` (13);
  - `components/` (11 eliminados y 10 movidos);
  - `context/CinepolisContext.tsx`;
  - `types/` (`cinepolis.ts` pasó a `adapters/cinepolis/dto.ts`);
  - `cine.css` y `styles.css`.
- **Navegación propia:** `App.tsx` elegía la página comparando la ruta, y `navegar()` usaba `history.pushState`. La reemplaza React Router.
- **Tailwind** (`tailwindcss`, `@tailwindcss/vite`) y **`qrcode.react`**.
- **`.env`**, que tenía `VITE_API_URL` y `VITE_HUB_URL` fijos en la compilación. Lo reemplaza `public/config.json`, que se lee al cargar la página. Además, el servidor de Vite reenvía `/api` y `/hubs` a Kong.
- **El parche de compilación para SignalR 8**, que ya no hace falta con SignalR 10.

**Archivos movidos:** son las piezas visuales que el equipo había copiado del borrador. Vuelven a su lugar en la estructura del borrador:
- `BrandMark` pasa a `app/layout`;
- `DateStrip` y `MovieView` pasan a `features/billboard`;
- `PaymentForm` y `TicketCard` pasan a `features/checkout`;
- `ProductGrid` pasa a `features/food`;
- `QuantityStepper` pasa a `shared/ui`;
- `tokens.css` pasa a `styles`.

### Qué se agregó en `frontend/src`

| Carpeta | Archivos | Líneas | Contenido |
|---|---|---|---|
| `app` | 30 | 1,572 | Rutas, encabezado, pie, pantalla de carga, selector de cines, buscador, carrito, consultas de TanStack Query y estado con Zustand. |
| `domain` | 4 | 513 | Modelos y puertos que usan las pantallas. |
| `adapters` | 7 | 1,644 | Adaptador `cinepolis`: cliente HTTP, hub, DTO, conversiones y contenido editorial. |
| `features` | 70 | 4,858 | Siete áreas: inicio, cartelera, asientos, compra, dulcería, cuenta y contenido. |
| `shared` | 28 | 1,333 | Componentes de interfaz (diálogo, selector, temporizador, QR, logotipo animado) y utilidades (dinero, puntos, fechas, errores, almacenamiento). |
| `mocks` | 4 | 732 | Simulador de la API del equipo para trabajar sin backend. |
| `styles` | 2 | 214 | Variables de diseño y estilos globales. |
| `assets` | 1 | 9 | Logotipo para fondo oscuro. |

Las cifras incluyen las pruebas de cada carpeta y los archivos sin seguimiento.

### Pantallas

| GitHub | Rama local |
|---|---|
| `/` y `/cartelera` mostraban la cartelera; `/preventas`, la misma vista filtrada a preventas. | `/` es un inicio propio: en cartelera, próximamente y eventos (ahí aparecen las preventas), destacados y experiencias. `/cartelera` tiene filtros de selección múltiple que quedan en la URL. |
| `/pelicula/{id}` o `/peliculas/{id}` | `/peliculas/{id}-{titulo}` |
| `/compra/boletos`, `/asientos`, `/dulceria` y `/pago` | `/compra/{funcion}`, con los pasos dentro de la misma pantalla. |
| `/confirmacion/WEB-…` | `/compras/{folio}` |
| `/auth` y `/mis-boletos` | `/mi-cuenta`, que reúne el acceso, el alta Club y las compras. |
| `/dulceria` | `/dulceria` y `/dulceria/pago` |
| `/club` | `/club` |
| — | `/promociones`, `/ayuda` y `/legal/{página}` |

Cada pantalla se descarga la primera vez que se visita.

### Dependencias

| Cambio | Paquetes |
|---|---|
| Se quitan | `tailwindcss`, `@tailwindcss/vite`, `qrcode.react`. |
| Se agregan | `@tanstack/react-query` 5.108.4, `react-router` 8.5.3, `zustand` 5.1.0, `zod` 4.6.7 (valida `config.json`) y `qrcode-generator` 2.0.4. |
| Se agregan para desarrollo | ESLint con `typescript-eslint` y `react-hooks`, Vitest 5.1.1, Testing Library y `happy-dom`. |
| Se actualizan (rango declarado en GitHub → versión fija) | `@microsoft/signalr` `^8.0.0` → 10.0.11, `vite` `^7.0.0` → 8.3.8, `@vitejs/plugin-react` `^5.0.0` → 6.3.0, `lucide-react` `^0.468.0` → 1.81.0, `react` y `react-dom` `^19.0.0` → 19.3.1. |

- Las versiones quedan fijas, sin `^`.
- `package.json` exige Node.js 24 o posterior.
- Hay scripts nuevos: `lint`, `typecheck`, `test` y `check`, que ejecuta los tres y la compilación.

### Pruebas

GitHub no tiene pruebas del frontend. La rama local tiene 14 archivos con 74 pruebas, entre ellas una compra completa y el abono y pago con puntos del Club contra el simulador con el adaptador real.

## Commits

| Commit | Archivos | Líneas | Qué hace |
|---|---|---|---|
| `df3b1` fix: Permitir ejecutar el proyecto en local | 339 | +148 / −6,321 | `.gitignore`, deja de versionar `bin/` y `obj/`, OTP en el log y reporte de revisión. |
| `64dc2` feat(frontend): Usar el borrador React conectado a la API del equipo | 237 | +15,116 / −3,155 | Frontend nuevo, adaptador a la API, alta Club y límite de sabores. |
| `1138e` Merge fix/ejecucion-local en feat/frontend-borrador | — | — | Une las dos ramas, sin conflictos. |
| `45f77` refactor(frontend): Quitar el contrato duplicado y simular la API del equipo | 39 | +784 / −3,008 | Quita el modo `http`, crea el simulador nuevo y agrega la librería QR. |
| Sin commit | 44 modificados y 14 nuevos | +717 / −112, sin contar los nuevos | Barra de fechas completa, imágenes de productos, mejoras de `mejoras-react` y documentos (sección 5). |

## 1. Ejecución local (`df3b1`)

| Problema | Corrección |
|---|---|
| Los 334 archivos de `bin/` y `obj/` estaban versionados. Cada compilación los modificaba y bloqueaba `pull`, `checkout` y `merge`. | `.gitignore` en la raíz; los archivos se sacaron del índice, sin borrarlos del disco. |
| Sin `Smtp:Host`, pedir código, registrarse o entrar a Club respondía 500. | `CorreoOtpDesarrollo`: solo en `Development` y sin `Smtp:Host`, el código OTP se escribe en el log. Fuera de desarrollo SMTP sigue siendo obligatorio. |

Los demás hallazgos de la revisión, como la contraseña de la base expuesta en `appsettings.Development.json`, están en [reporte-revision-integracion.md](reporte-revision-integracion.md).

**Al integrar:** cada integrante verá `bin/` y `obj/` como eliminados del repositorio. Antes del `pull` hay que detener la API: si está corriendo, Windows no deja borrar los `.dll`.

## 2. Frontend nuevo (`64dc2`)

**Stack:** React 19, React Router, TanStack Query, Zustand, CSS Modules, Vitest. Requiere **Node.js 24**.

**Arquitectura:** las pantallas solo conocen los puertos de `src/domain/ports.ts`, y `src/adapters/cinepolis` los implementa sobre la API:

| Archivo | Responsabilidad |
|---|---|
| `adapters.ts` | Catálogo, sala, compra, dulcería, cuenta y contenido. |
| `client.ts` | `fetch` con JWT de Club; convierte los Problem Details en errores de la interfaz. |
| `hub.ts` | Una sola conexión a `SalaHub`, compartida por el mapa en tiempo real y los apartados. |
| `mappers.ts` | Conversión de DTO y cálculo de precios con las mismas reglas del backend. |
| `content.ts` | Contenido editorial que la API aún no publica. |

**Cómo se adaptó a la API:**
- **Cartelera:** llega agrupada por película, formato y horario, y se aplana en funciones.
- **Apartados:** van por el hub (`SeleccionarAsiento` / `LiberarAsiento`), asiento por asiento. Si uno falla, se liberan los demás.
- **Total:** se calcula en el navegador solo para mostrarlo y se envía como `totalEsperado`. Si no coincide, la API responde 409 y se pide revisar.
- **Folios de invitado:** se guardan en este navegador para poder consultarlos en "Mi cuenta".

**Funciones agregadas:**
- **Alta de socios Club** en Mi cuenta (`POST /auth/registro`). La API gasta el código OTP al primer intento correcto, aunque el correo no tenga cuenta. Por eso la casilla "Es mi primera vez" se marca antes de enviar el código.
- **Límite de sabores por tamaño:** el personalizador lee `maximosPorTamano` (por ejemplo, Jumbo admite 2 sabores y Para llevar, 4) y cobra solo el sabor extra más caro, como el backend.

## 3. Refactorización, fase 1 (`45f77`)

| Antes | Ahora |
|---|---|
| Tres modos: `mock`, `http` (contrato propio del borrador) y `cinepolis`. | Dos modos, `cinepolis` y `mock`, con el mismo adaptador. |
| Simulador de un contrato que el backend no implementa (unas 2,500 líneas con su adaptador). | Simulador de la API del equipo en `src/mocks` (unas 600 líneas): mismas rutas, errores y métodos del hub. |
| Pago simulado con "aprobar" o "rechazar". | Un solo método de pago; la API aún no tiene pasarela. |
| Generador QR propio, limitado a 53 bytes. | `qrcode-generator` 2.0.4 (MIT, sin dependencias, genera en el navegador). |

**Tamaño de `frontend/src`:** unas 12,300 líneas antes de la fase 1 y unas 10,150 después. Con los cambios sin commit son 11,035.

**Configuración:** `Dockerfile` y `40-runtime-config.sh` aceptan `API_MODE=cinepolis|mock`, y el hub por omisión es `/hubs/sala`.

**Fallo corregido:** la API entrega un `qrPayload` protegido con DataProtection de unos 155 caracteres, y el generador anterior solo admitía 53 bytes. Por eso la página del comprobante se caía después de pagar. Lo descubrió el simulador, que imita esa longitud.

## 4. Merge (`1138e`)

Une `fix/ejecucion-local` con la rama del frontend, sin conflictos. Hubo que detener la API, porque bloqueaba los `.dll` de `bin/`.

## 5. Cambios sin commit

### 5.1 Correcciones

| Problema | Causa | Corrección |
|---|---|---|
| Faltaban películas y funciones. | La barra de fechas mostraba siempre 14 días, pero la API vende hasta 32 días adelante. Quedaban ocultas 3,523 de 6,409 funciones y 7 de 30 películas. | `listScreeningDates` acepta película nula y consulta `/cartelera` completa. La barra va de hoy a la última fecha con funciones, con 14 días como mínimo. Cartelera, inicio y detalle de película la usan. |
| Los productos mostraban solo la tarjeta de color. | La API envía `imagenUrl`, pero el modelo no la leía. | `Product.imageUrl` acepta solo URL `https` absolutas. `ProductArt` muestra la imagen y vuelve a la tarjeta con la inicial si no hay URL o no carga. |

**Imágenes:** vienen del CDN público de Cinépolis (`foods-static-content.cinepolis.com`). Se cargan sin `Referer`. La CSP ya admitía imágenes `https:`. Si el proyecto no debe depender de ese dominio, hay que copiar las imágenes a un almacenamiento propio.

### 5.2 Mejoras de la rama `mejoras-react` del borrador

La rama `mejoras-react` del repositorio borrador tiene 2 commits: `edab6` (identidad visual) y `dbf3d` (dulcería y Club). Se integraron todos, adaptados a la API del equipo.

| Cambio | Cómo se integró |
|---|---|
| Logotipo nuevo, favicon y pantalla de carga con el logotipo animado (`Splash`, `CineLoader`). | Tal cual. `ShowtimeGroups.tsx` se combinó a mano para conservar «Elegir asientos» cuando la API no da la ocupación. |
| Estilos del inicio, la cartelera, los horarios y los estados de carga. | Tal cual. |
| Dulcería con secciones por categoría en «Todo». | Tal cual. |
| Club con alta en `/club`, tarjeta digital, nivel, saldo, movimientos y pago con puntos, todo simulado en el navegador. | Adaptado: el alta sigue en Mi cuenta, que regresa a `/club`. La tarjeta, el nivel, las visitas y el saldo vienen de `GET /club/perfil`. Los movimientos se arman con las compras del socio. El pago con puntos envía `formaPago: "Puntos"` y el 409 de saldo insuficiente se muestra como `INSUFFICIENT_POINTS`. Los niveles son de referencia (`content.ts`), porque la API no publica `nivel_club`. |

Código nuevo para el Club: `ClubPort` (`getProgram`, `getMembership`) en `domain/ports.ts`, los modelos `ClubLevel`, `ClubProgram` y `ClubMembership`, `toClubMembership` en `mappers.ts` y `useClubProgram`/`useClubMembership` en `app/queries.ts`. `Purchase` gana `paidWithPoints` y `pointsEarnedCents`. El simulador calcula el saldo, las visitas y el nivel como lo haría la base. El detalle está en [integracion-frontend-borrador.md](integracion-frontend-borrador.md).

### 5.3 Documentos

Se actualizaron `README.md`, `frontend/README.md`, `integracion-frontend-borrador.md` y las notas sobre el Club de `frontend/docs` (que siguen siendo históricos), y se agregaron `contexto-agentes-ia.md` (contexto para los agentes de IA del equipo) y este reporte.

## Verificación

- `npm run check`: lint, tipos, **74 pruebas en 14 archivos** y compilación. Antes de la fase 1 eran 88; las que se fueron probaban el contrato eliminado. Las 13 nuevas cubren la barra de fechas, la URL de imagen, `ProductArt`, la membresía Club, el abono y pago con puntos y la página del Club.
- `dotnet build` del backend: 0 advertencias, 0 errores.
- **En el navegador, contra la API y Kong locales:**
  - cartelera real (30 películas, 19 complejos);
  - mapa de sala en tiempo real y apartado con temporizador de 7 minutos;
  - dulcería con el límite de sabores (Jumbo 2, Para llevar 4, total $162);
  - flujo de compra hasta el formulario de pago;
  - barra de fechas del 28 de noviembre al 29 de diciembre en Cinepolis La Florida, con funciones del 16 de diciembre;
  - 47 de 47 imágenes de productos, también a 375 px.
- **En el navegador, en modo `mock`:**
  - compra completa hasta el comprobante con QR, también después de recargar;
  - pantalla de carga, logotipo nuevo y dulcería por secciones;
  - alta Club desde `/club`, regreso a `/club` con la tarjeta y 0 puntos;
  - dos compras de $474 abonaron 23.7 puntos cada una; con 47 puntos, un chocolate de $35 se pagó con puntos; el saldo quedó en 12 con los movimientos −35, +23.7 y +23.7;
  - en 375 px, sin desbordes ni errores en consola.
- **Sin verificar** (escribirían en la base compartida):
  - pagar contra la API real;
  - el login y el alta de Club de punta a punta;
  - el Club contra la API real: perfil, abono y pago con puntos (la base compartida no respondía, probablemente por la VPN);
  - escanear el QR con un teléfono.

## Pendientes

**Requieren cambios en la API:**
1. **Pago real:** el checkout registra la venta sin cobrar.
2. **Login sin cuenta:** el código OTP se gasta aunque el correo no tenga cuenta. Conviene no consumirlo o responder algo distinto.
3. **Apartados ligados a la conexión:** si la página se recarga, el apartado deja de servir, aunque los asientos siguen bloqueados hasta 7 minutos.
4. **Ocupación y precio "desde"** en la cartelera; hoy los horarios dicen "Elegir asientos".
5. **Contenido editorial, cancelación, idempotencia, fecha de estreno y formatos por complejo.**
6. **Categorías de películas:** todas tienen `categoria = 'Cartelera'` y ninguna función es preventa, así que "Estreno", "Preventa" y "Próximamente" salen vacías. Es un dato de la base, no del frontend.
7. **Club:**
   - El checkout solo inserta en `detalle_puntos`; en el repositorio nada actualiza `cuenta_club.puntos_acumulados` ni `visitas_semestre_actual`. Si la base no tiene un trigger, el saldo y el nivel no cambian al comprar. Hay que confirmarlo.
   - Faltan `GET /club/niveles` (hoy los niveles se copian en `content.ts`) y un historial de puntos (hoy se arma con las 20 compras más recientes).
   - Los beneficios por nivel (precios especiales, descuentos, 2×1) no se aplican al cobro.

**Del frontend:**
1. **Cartelera completa:** sin cines elegidos se descargan unos 1.5 MB.
2. **Compra recuperada:** no trae clasificación, tipo de sala ni idioma.
3. **Fase 2 de la refactorización** (propuesta):
   - dividir `adapters.ts` en un adaptador por puerto;
   - pasar el flujo de compra a una máquina de estados.

El detalle está en [integracion-frontend-borrador.md](integracion-frontend-borrador.md).

## Cómo ejecutar

1. API (terminal 1) y Kong (terminal 2), como en la sección 8 del README. Si Kong no responde en el puerto 8000, levántalo con `docker compose up -d kong`.
2. Frontend (terminal 3):

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Para trabajar sin backend, cambia `"apiMode"` a `"mock"` en `frontend/public/config.json`, sin incluirlo en un commit.
