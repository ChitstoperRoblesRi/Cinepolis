# Integración del borrador React con la API del equipo

**Rama:** `feat/frontend-borrador`, creada desde `feat/migracion-nuevo-frontend`.

`frontend/` es ahora el borrador del sitio público: React 19, React Router, TanStack Query, Zustand y CSS Modules. El frontend anterior sigue disponible en el historial de Git.

La API no cambió. El borrador habla con ella mediante un adaptador nuevo en `frontend/src/adapters/cinepolis`, que implementa los mismos puertos (`src/domain/ports.ts`) que ya usaba el simulador. Por eso las pantallas casi no cambiaron.

## Cómo ejecutarlo

1. Levanta la API y Kong, como en la sección 8 del README (terminales 1 y 2).
2. Instala, revisa y arranca el frontend:

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run check
npm.cmd run dev -- --port 5173 --strictPort
```

Notas:

- Requiere **Node.js 24**. El borrador lo exige en `engines`.
- `public/config.json` elige el modo `cinepolis`. El servidor de Vite reenvía `/api` y `/hubs` a Kong (`http://localhost:8000`), así que no hace falta CORS.
- Para usar Kestrel directo: `$env:VITE_PROXY_TARGET = 'http://localhost:5000'`.
- Para trabajar sin backend, cambia `apiMode` a `"mock"` en `public/config.json`.

## Archivos

| Archivo | Qué hace |
|---|---|
| `src/adapters/cinepolis/adapters.ts` | Implementa catálogo, sala, compra, dulcería, cuenta y contenido sobre la API. |
| `src/adapters/cinepolis/hub.ts` | Una sola conexión a `SalaHub`: canal en tiempo real y apartados de asientos. |
| `src/adapters/cinepolis/mappers.ts` | Convierte los DTO al modelo del frontend; precios con las mismas reglas del backend. |
| `src/adapters/cinepolis/client.ts` | `fetch` con JWT de Club; traduce los Problem Details a `ApiError`. |
| `src/adapters/cinepolis/content.ts` | Contenido editorial que la API aún no publica. |
| `src/adapters/cinepolis/dto.ts` | Contratos JSON de la API, copiados del frontend anterior. |
| `src/adapters/cinepolis/mappers.test.ts` | 7 pruebas de las conversiones. |

**Cambios fuera del adaptador:**

- `app/config.ts` y `app/services.ts` agregan el modo `cinepolis`.
- `shared/lib/errors.ts` y `messages.ts` agregan los códigos `CONFLICT`, que muestra el texto del 409, y `CLUB_LOGIN_FAILED`.
- `vite.config.ts` usa Kong como destino del proxy por omisión.
- `ShowtimeGroups.tsx` no inventa la ocupación cuando no se conoce.
- `PaymentForm.tsx` y `FoodView.tsx` ajustan textos que describían reglas del simulador.
- **Alta de socios.** `AccountPort.register` es opcional en `domain/ports.ts`. `AccountView.tsx` lo ofrece solo si el adaptador lo implementa. Lo cubre `AccountView.test.tsx`.
- **Límite por elección.** `ModifierRule` gana `maxByOption` y `chargeHighest`. `features/food/selection.ts` (`maxFor`, `fitChoices`) y `ProductCustomizer.tsx` los aplican.

## Correspondencia con la API

| Puerto del borrador | API del equipo |
|---|---|
| `bootstrap` | `GET /ciudades` + `GET /complejos` |
| `listMovies`, `listScreenings` | `GET /cartelera?complejoId&fecha`. Una sola consulta sin `complejoId` cuando se ven todos los cines. Caché de 2 minutos. |
| `getMovie`, `listScreeningDates` | `GET /peliculas/{id}`. El slug lleva el id: `970-ebenezer-...`. |
| `getScreening` | No hay endpoint. Se busca en lo ya consultado; al recargar, `GET /funciones/{id}/asientos` da el complejo y se busca en su cartelera. |
| `getLayout`, `getSeatState`, `getTicketPrices` | `GET /funciones/{id}/asientos`. La columna 1 queda a la derecha, como antes. |
| Canal de asientos | Hub `UnirseAFuncion` / `DejarFuncion` y evento `AsientoActualizado`. |
| `createHold`, `updateHold`, `releaseHold` | Hub `SeleccionarAsiento` / `LiberarAsiento`, asiento por asiento. Si uno falla, se liberan los demás y se reporta el conflicto. |
| `createQuote` | Se calcula en el navegador con las mismas reglas que `OrdenCompraBuilder` y `CalculadoraPrecioDulceriaContext`. |
| `createPurchase` | `ObtenerTokenReserva` + `POST /ordenes/checkout` con `totalEsperado`. Si el backend calcula otro total, responde 409 y se pide revisar. |
| `getPurchase`, `listMyPurchases` | `GET /ordenes/{folio}`; `GET /ordenes` con sesión, más los folios de invitado guardados en este navegador (`cinepolis.foliosInvitado`). |
| `listProducts` | `GET /dulceria?complejoId`. |
| `requestCode`, `verifyCode`, `getSession` | `POST /auth/codigo`, `POST /auth/login`, `GET /club/perfil`. El JWT se guarda en `sessionStorage` (`cinepolis.club`), igual que antes. |
| `register` | `POST /auth/registro` con correo, código, usuario Club, nombre, apellidos y fecha de nacimiento. |

## Verificado

- `npm run check`: lint, tipos, 88 pruebas y compilación.
- En el navegador, contra la API y Kong locales:
  - Inicio con carrusel y cartelera reales (30 películas, 19 complejos).
  - Selector de cines por ciudad y ficha de película con fechas y horarios.
  - Mapa de sala en tiempo real y apartado de un asiento con el temporizador de 7 minutos.
  - Tipo de boleto con cargo por servicio, dulcería real (116 productos) con personalización y total cotizado ($95 + $133 + $6 = $234), hasta el formulario de pago.
  - Al salir, el asiento volvió a quedar `disponible` en la base.
  - Recarga directa de `/compra/{id}`, Dulcería, Mi cuenta y Promociones, también en 375 px.
  - Límite de sabores en Palomitas: Jumbo admite 2; Para llevar, 4. Al volver de Para llevar a Jumbo se conservan los 2 primeros sabores. Precio: $133 + $29 = $162, porque se cobra solo el sabor extra más caro.
  - Sin errores en consola.
- **Sin verificar:** pagar (registraría una venta real en la base compartida), y el inicio de sesión y el alta de Club de punta a punta (escriben en `otp_verificacion` y en socios). El alta se probó con pruebas de componente.

## Limitaciones y pendientes

### Requieren cambios en la API

1. **Pago real.** El checkout registra la venta sin cobrar. El formulario lo dice en este modo.
2. **Apartados ligados a la conexión.** Si la página se recarga o la conexión se reconecta, el servidor ve otra conexión y el apartado deja de servir. El usuario debe elegir de nuevo, aunque los asientos siguen bloqueados hasta 7 minutos.
3. **El inicio de sesión gasta el código aunque el correo no tenga cuenta.** `AutenticarAsync` marca el OTP como usado al primer código correcto, aun sin socio. Por eso Mi cuenta pregunta antes de enviar el código ("Es mi primera vez: crear mi cuenta Club") y pide los datos del alta en el mismo paso. Si alguien se equivoca de casilla, debe pedir un código nuevo. Conviene que la API no consuma el código cuando no existe la cuenta, o que responda algo distinto para "correo sin cuenta".
4. **Ocupación y "desde $" en la cartelera.** La cartelera no los publica, así que los horarios muestran "Elegir asientos". Sumar `capacidad` y `ocupados` por función a `FuncionDto` lo resolvería.
5. **Contenido editorial** (inicio, promociones, páginas legales, preguntas frecuentes). Se sirve desde `content.ts`. Las promociones son informativas y no se aplican en línea.
6. **Cancelación, idempotencia y fecha de estreno.**
   - La cancelación se hace en taquilla.
   - El reintento de pago solo se protege en el navegador.
   - La ficha muestra como "Estreno" la primera fecha programada, porque la API no publica la fecha de estreno.
7. **Formatos por complejo.** `Complex.formats` llega vacío. El filtro por formato del buscador y del selector de cines no tiene opciones.

### Del frontend

1. **Imágenes de productos.** El modelo `Product` no tiene imagen, así que la dulcería muestra la inicial. La API sí envía `imagenUrl`.
2. **Tamaño de la cartelera completa.** Sin cines elegidos, el inicio pide la cartelera de todos los complejos (unos 1.5 MB y 1.6 s en local). Conviene un endpoint de películas sin horarios o paginación.
3. **Datos de la compra.** La compra recuperada no trae clasificación, tipo de sala, proyección ni idioma, porque `BoletoTicket` no los incluye.
