# Integración del borrador React con la API del equipo

**Rama:** `feat/frontend-react`, creada desde `feat/migracion-nuevo-frontend`.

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
- Para trabajar sin backend, cambia `apiMode` a `"mock"` en `public/config.json`. El simulador usa el mismo adaptador (ver «Simulador»).

## Archivos

| Archivo | Qué hace |
|---|---|
| `src/adapters/cinepolis/adapters.ts` | Implementa catálogo, sala, compra, dulcería, cuenta, Club y contenido sobre la API. |
| `src/adapters/cinepolis/hub.ts` | Una sola conexión a `SalaHub`: canal en tiempo real y apartados de asientos. |
| `src/adapters/cinepolis/mappers.ts` | Convierte los DTO al modelo del frontend; precios con las mismas reglas del backend. |
| `src/adapters/cinepolis/client.ts` | `fetch` con JWT de Club; traduce los Problem Details a `ApiError`. |
| `src/adapters/cinepolis/content.ts` | Contenido editorial que la API aún no publica, incluidos los niveles de referencia del Club (`CLUB_LEVELS`). |
| `src/adapters/cinepolis/dto.ts` | Contratos JSON de la API, copiados del frontend anterior. |
| `src/adapters/cinepolis/mappers.test.ts` | 10 pruebas de las conversiones, entre ellas la membresía Club. |
| `src/mocks/` | Simulador de la API del equipo: `data.ts` (datos ficticios con la forma de los DTO), `server.ts` (rutas, Problem Details y métodos del hub) e `index.ts` (`fetch` y conexión falsos). |
| `src/mocks/mocks.test.ts` | 4 pruebas que recorren el adaptador real sobre el simulador: compra completa, choque de asientos, alta Club, y abono y pago con puntos. |

**Cambios fuera del adaptador:**

- `app/config.ts` y `app/services.ts`: solo quedan los modos `cinepolis` y `mock`, y los dos pasan por `createCinepolisAdapters`.
- `shared/lib/errors.ts` y `messages.ts` agregan los códigos `CONFLICT`, que muestra el texto del 409, `CLUB_LOGIN_FAILED` e `INSUFFICIENT_POINTS` (el 409 «El saldo vigente de Club no cubre el total de la compra.»).
- `vite.config.ts` usa Kong como destino del proxy por omisión.
- `ShowtimeGroups.tsx` no inventa la ocupación cuando no se conoce.
- `PaymentForm.tsx` y `FoodView.tsx` ajustan textos que describían reglas del simulador.
- **Alta de socios.** `AccountPort.register` es opcional en `domain/ports.ts`. `AccountView.tsx` lo ofrece solo si el adaptador lo implementa. Lo cubre `AccountView.test.tsx`.
- **Límite por elección.** `ModifierRule` gana `maxByOption` y `chargeHighest`. `features/food/selection.ts` (`maxFor`, `fitChoices`) y `ProductCustomizer.tsx` los aplican.
- **Barra de fechas hasta la última función.** El borrador mostraba 14 días fijos, como su simulador, pero la API vende con semanas de anticipación: el 28 de noviembre 3,523 de 6,409 funciones y 7 películas quedaban fuera. Ahora `listScreeningDates(null, cines)` da las fechas de toda la cartelera, y `buildScheduleDays` (`features/billboard/dates.ts`) muestra al menos 14 días y llega hasta la última función. Los días sin funciones aparecen deshabilitados. Lo usan el inicio, la cartelera y la ficha de película. Lo cubre `dates.test.ts`.
- **Imágenes de productos.** `Product.imageUrl` toma `imagenUrl` de la API (solo URLs `https`). `ProductArt` en `ProductGrid.tsx` muestra la foto y, si falta o no carga, la tarjeta con la inicial. Lo cubre `ProductGrid.test.tsx`. Las imágenes vienen del servidor de contenido de Cinépolis (`foods-static-content.cinepolis.com`), como están en `producto_dulceria.imagen_url`.
- **Mejoras de la rama `mejoras-react` del borrador** (ver la sección siguiente).

## Mejoras de la rama `mejoras-react` del borrador

La rama `mejoras-react` del repositorio borrador trae 2 commits: `edab6` (identidad visual) y `dbf3d` (dulcería y Club). Se integraron todos sus cambios, adaptados a la API del equipo.

**Identidad visual (`edab6`), tal cual:**

- Logotipo nuevo: `public/favicon.svg`, `src/assets/logo-fondo-oscuro.svg` y `BrandMark.tsx`. La carpeta `frontend/logo/` guarda las fuentes (SVG y `loader-cine.html`).
- `app/Splash.tsx`: pantalla de carga con la animación del logotipo al abrir el sitio. `main.tsx` la monta en su propia raíz y la retira cuando la app está lista y la animación terminó.
- `shared/ui/CineLoader.tsx`: el logotipo animado sustituye al indicador de carga de `StateView` y cubre la pantalla mientras cargan las rutas diferidas (`App.tsx`).
- Ajustes de estilo en el inicio, la cartelera y los horarios. `ShowtimeGroups.tsx` se combinó a mano: conserva el «Elegir asientos» de esta rama cuando la API no da la ocupación.
- `cambios.md` del borrador no se copió: describe ese repositorio.

**Dulcería (`dbf3d`):** en «Todo», `FoodCatalog.tsx` agrupa los productos en secciones por categoría.

**Club (`dbf3d`), adaptado.** El borrador simulaba un Club propio, con alta desde `/club`, saldo y movimientos guardados en el navegador. Aquí todo sale de la API:

| Borrador | Esta rama |
|---|---|
| Formulario de alta en `/club`. | El alta sigue en Mi cuenta (`POST /auth/registro`): con esta API solo los socios inician sesión. `/club` lleva a `/mi-cuenta?destino=club` y, al entrar o registrarse, Mi cuenta regresa a `/club`. |
| Niveles en el simulador. | `ClubPort.getProgram` devuelve `CLUB_LEVELS` de `content.ts` (Fan 5 %, Fanático 10 %, Súper Fanático 10 %; desde 0, 12 y 24 visitas). La API no publica `nivel_club`. |
| Tarjeta, nivel, visitas y saldo locales. | `ClubPort.getMembership` usa `GET /club/perfil`: número de tarjeta (con QR `CPC1:{tarjeta}`), nivel, porcentaje, visitas del semestre, siguiente nivel, saldo y vencimiento. Sin sesión devuelve `null`. |
| Historial de movimientos local. | La API no publica `detalle_puntos`. Los movimientos se arman con las compras del socio (`GET /ordenes` y `GET /ordenes/{folio}` de las 20 más recientes): `puntosAcreditados` suma y una compra pagada con puntos resta su total. |
| Pago con puntos simulado. | `PaymentForm.tsx` ofrece «Pagar con mis puntos» si el saldo cubre el total y envía `formaPago: "Puntos"`. Si el saldo no alcanza, la API responde 409 y se muestra `INSUFFICIENT_POINTS`. |

`Purchase` gana `paidWithPoints` y `pointsEarnedCents`. El comprobante dice «Pagada con puntos del Club» o «Sumaste N puntos del Club». Los precios especiales, descuentos y 2×1 de los niveles son informativos: la API no los aplica al cobro, y la página lo aclara.

## Mejoras de experiencia del borrador (rama `feat/mejoras-ux-borrador`)

Se trajeron los commits `d213c` y `b94e5` de la rama `feat/animaciones-menu` del borrador, sin su simulador ni su adaptador HTTP, que aquí no existen. Contienen las correcciones de la revisión contra cinepolis.com:

| Cambio | Aquí |
|---|---|
| «Salir» de la compra reemplaza la entrada del historial; «Volver» en la ficha lleva al inicio si vienes de una compra. | Igual. |
| La barra de fechas centra el día sin mover la página. | Igual. |
| Números en cada asiento y números de columna arriba y abajo del mapa. | Igual (`seatLabels.ts`, con prueba). |
| La dulcería abre en el cine de los últimos boletos (`cp-last-ticket`). | Reemplazado en `feat/ajustes-revision-cinepolis`: la Dulcería usa el cine de la compra en curso o el primero de la barra. |
| La pantalla de carga acelera cuando el sitio está listo. | Igual. |
| En el paso Alimentos se quita «¿Cuándo los recoges?» y se agrega un código promocional. | La API no tiene códigos: el adaptador responde «Los códigos promocionales aún no se aplican en compras en línea.», como con las promociones. |
| Una película por fila en la cartelera y botón «Filtros» en el inicio y en la ficha. | Igual. |
| Carrito con boletos (`cp-active-order`): al salir de la compra los asientos siguen apartados, y desde el carrito se editan asientos, alimentos, cine u horario. | El apartado de la API vive en la conexión SignalR. El hub la mantiene abierta mientras haya apartados, así que el carrito sobrevive a la navegación; **al recargar el apartado se pierde**, el carrito lo detecta al abrir el sitio (`verifyActiveOrder`) y avisa. |
| La Dulcería suma los alimentos a la compra de boletos del mismo cine. | La API marca todos los productos sin folio: se usa la categoría. Los promocionales se reconocen por nombre (`inCategories`), porque aquí el código de categoría es el id numérico; eso también corrige la exclusión de promocionales en la compra, que no funcionaba. |
| Editar la configuración de un producto desde el carrito y las listas. | Igual. `BaseDialog` ya no cierra el diálogo exterior al cerrar uno anidado. |
| Pestañas con los otros horarios arriba del mapa. | Igual. |
| Menús desplegables en el encabezado, con animación y fondo oscurecido. | Igual. |
| Próximamente conserva la estructura de la cartelera. | Igual. |
| Dulcería con folio cancelado. | No aplica: la API del equipo no pide folio para alimentos. |

Verificado con `npm run check` (79 pruebas en 17 archivos) y en el navegador en modo `mock`: menú desplegable, números de asiento, pestañas de horario, código promocional con su aviso, carrito con boletos y alimentos tras salir de la compra, alimentos de la Dulcería sumados a esa compra, aviso al recargar y Próximamente. **No probado contra la API real.**

## Ajustes de la revisión contra cinepolis.com (rama `feat/ajustes-revision-cinepolis`)

| Punto | Cambio |
|---|---|
| Nombres de cine | `complexDisplayName` quita «Cinépolis» y «VIP» del nombre de la API y corrige acentos; `ComplexName` agrega el distintivo **VIP** al final, como en el sitio oficial. |
| Regla de negocio: sin folio | Los alimentos ya no piden folio: cada compra se identifica por su QR y se pueden comprar solo alimentos. Se quitó `lastTicket.ts` (la clave `cp-last-ticket` ya no se escribe). |
| Dulcería | Usa el cine de la compra en curso o, si no hay, el primero de la barra; ya no tiene el selector «¿En qué complejo recoges?». Las categorías repetidas de la API («Bebidas Calientes» y «Bebidas calientes») se juntan. |
| Alimentos en la compra | Se quitó «Agregado a tu compra»: los alimentos se editan en el resumen (`OrderSummary` con `foodEditor`). Las partes de cada producto van como viñetas. |
| Un solo cine con boletos | Con boletos en el carrito la barra muestra solo ese cine. Elegir otro desde la barra, el selector o el buscador pide confirmar y vacía el carrito (`orderGuard.ts`). |
| Cambiar de función | Abrir otra función con boletos en el carrito avisa en la página actual (bloqueo `replace-order`); «Conservar mis boletos» ya no lleva a la compra anterior. |
| Tráiler en el carrusel | `HeroMedia` reproduce el tráiler (`.mp4`) en silencio en pantallas de 768 px o más; en celular, con «reducir movimiento» o con ahorro de datos, muestra la imagen. La CSP agrega `media-src` para el CDN de Cinépolis. |
| Otros días | Inicio y Cartelera listan «En otros días»: películas sin funciones el día elegido pero con funciones después, con su próxima fecha (`listMovieDates`). |
| Formatos en el buscador | Si los complejos no traen formatos, se toman de las películas (`formatsOf`). |
| Mega menú de Dulcería | Muestra productos destacados con imagen (del catálogo VIP o tradicional según el cine) y las categorías. |
| Imágenes del mega menú | La imagen toma el ancho de la tarjeta (antes tenía alto fijo y tapaba a las vecinas). |
| Alimentos de un solo cine | Con alimentos en el carrito (sin boletos), elegir otro cine o abrir una función de otro cine pide confirmar y vacía el carrito (`confirmOpenScreening`). Una función del mismo cine abre sin aviso. |
| Dulcería con un cine | Al entrar a la Dulcería solo queda elegido el primer cine de la barra. |
| Opciones opcionales | Una opción única que no es obligatoria se quita tocándola otra vez, así que se puede dejar sin elegir. |
| Personalizador | La imagen del producto va arriba de la ventana, con el nombre debajo, como en el sitio oficial. |
| Resúmenes con muchos productos | La lista de alimentos de la Dulcería y del resumen de la compra se desplaza sola, sin mover la página (solo en pantallas anchas). |

Verificado con `npm run check` (82 pruebas en 19 archivos); en el navegador con la API real (nombres, distintivo VIP, tráiler, imagen en 375 px, Dulcería, menú, buscador y «En otros días») y en modo `mock` (carrito de un solo cine, aviso al cambiar de cine, aviso al cambiar de función sin salir de la página, alimentos en el resumen con viñetas).

### Pendientes de la revisión que dependen de backend o de datos

1. **Banners promocionales en el carrusel:** falta el endpoint; ver `docs/solicitud-endpoint-banner-promo.md`.
2. **Imágenes VIP:** 31 productos se comparten entre catálogos y el VIP usa las imágenes tradicionales, porque la imagen vive en `producto_dulceria`. Hace falta una imagen por catálogo (cambio de base, sin autorizar).
3. **Íconos de opciones del personalizador:** `modificador_opcion.imagen_url` existe en la base, pero la API no lo publica.
4. **Asientos ocupados:** todos los asientos de las 43 funciones tienen `estado = 'disponible'`. El frontend sí pinta los ocupados (probado en `mock`); la ocupación del sitio oficial viene de las ventas reales de Cinépolis, que la base no tiene.
5. **Productos faltantes:** el responsable de la base aún no actualiza el catálogo de productos.

## Rediseño visual (rama `rediseño-front`)

Se adoptó la estética del prototipo `prototipo-ui-cinepolis` sin tocar la lógica ni la experiencia: solo estilos.

- **Tokens** (`styles/tokens.css`): mismos nombres, valores nuevos. Blanco, texto `#111827`, azul principal `#142B74`, acento `#879FF1`, gris `#6B7280`, bordes `#E5E7EB`; radios de 4, 6 y 8 px; sin sombras salvo al pasar el cursor. `--font-display` (Barlow Condensed) para títulos grandes en mayúsculas; Inter para todo lo demás. Se quitó Montserrat.
- **Encabezado** blanco de una línea con subrayado del acento en la sección actual. En el inicio, el encabezado y la barra de cines quedan transparentes sobre la portada y vuelven a blanco al bajar o al abrir el menú desplegable.
- **Portada**: tráiler oscurecido (imagen en celular, como antes), cartel a la izquierda, título condensado en el acento y botones planos.
- **Pantallas**: horarios, fechas, filtros, mapa de asientos (sala clara, ocupados en gris con diagonal, silla de ruedas con borde punteado), resumen lateral gris claro, dulcería, carrito, Club, promociones y pie de página oscuro.
- **Se conservó** todo lo que el prototipo no tenía: varios cines por ciudad y el distintivo VIP, menú desplegable y su versión de celular, filtros, «En otros días», personalizador, carrito, Club, cuenta, promociones y el aviso de prototipo no oficial. También se conservó la accesibilidad: el foco usa el azul principal porque el acento no da el contraste mínimo sobre blanco.

- **Logotipos** (entregados por el administrador del proyecto): el logotipo de Cinépolis va en el encabezado, el menú de celular, las barras de compra y el pie (`Wordmark`, fijo y del color del texto: azul principal, o blanco sobre la portada y el pie). La pantalla de carga lo dibuja una vez (`Wordmark animated`, acelera si el sitio ya está listo) y las esperas usan la «C» animada (`LoadingC` en `CineLoader`). Los trazos están en `shared/ui/brandShapes.ts`, copiados de `cinepolis-wordmark-animado.svg` y `cinepolis-C-loading.svg`; el ícono de la pestaña es la «C». Se quitaron el logotipo anterior y su animación del avión.

## Mejoras de experiencia (rama `feature-mejoras-ux`)

Revisión del responsable del frontend contra cinepolis.com. Cada punto, su causa y lo que se hizo:

| Punto | Causa | Cambio |
|---|---|---|
| La Dulcería dejaba tener dos cines | Al entrar se quitaba el segundo, pero la barra, el selector y el buscador permitían volver a agregarlo. | Modo de un solo cine (`singleComplex` en `app/stores/app.ts`): mientras la Dulcería está abierta, el selector usa botones de opción y oculta «Elegir todos», la barra dice «Cambiar cine» y el buscador reemplaza el cine. |
| Dulcería sin cine | Pedía elegir cine antes de ver productos. | Menú de todos los cines tradicionales juntos (`features/food/browse.ts`, `useProductsIn`), con «Desde» el precio más bajo. Al agregar un producto se abre el selector filtrado a los cines que lo venden y, al elegir, la personalización (`/dulceria?producto=`). |
| Tráileres que se quedan en un cuadro fijo | 6 de 20 tráileres están en HEVC (H.265): sin soporte del equipo, el navegador solo reproduce el audio. Otros tienen el índice al final del archivo, y FLYWHEEL pesa 403 MB en 4K. | `HeroMedia` vigila el video: sin imagen (`videoWidth` 0), más alto que 1080 px, sin arrancar en 8 s o sin cuadros nuevos en 2.5 s, muestra la imagen de la película. La corrección de fondo es de datos (pendiente 17). |
| Formatos bajo el nombre del cine | El buscador y el selector ya los mostraban, pero `GET /complejos` no los envía. | Se deducen de la cartelera completa (`complexFormatsOf`, `listComplexFormats`) y se guardan en los cines al arrancar. El selector también busca por formato. «MACRO XE» se muestra como «Macro XE». |
| Colores de clasificación | Todas las clasificaciones se veían iguales. | `data-rating` y `RatingBadge`: de verde (AA) a rojo (D) pasando por lima, amarillo y naranja; TBC y S/C en gris. La tinta cambia a oscura sobre los tonos claros para cumplir el contraste. |
| Promociones con fondo negro | El recuadro del beneficio conservaba el fondo oscuro anterior. | Fondo blanco con borde, texto negro y la cifra del color de la promoción. |
| Próximos estrenos | La API no publica películas por estrenarse; la categoría «Próximamente» de la cartelera siempre quedaba vacía. | Página `/proximamente` con tarjetas (cartel, fecha, clasificación, género y duración). Cuentan las películas en preventa o con su primera función después de mañana: «mañana» no basta porque la API omite las funciones que ya pasaron y, de noche, una película en cartelera solo tiene funciones mañana. Enlaces desde la cartelera, el menú desplegable («Ver todos los próximos estrenos») y el inicio («Ver todo»). |
| Clasificación TBC | Los datos: la base guarda «A» en películas que cinepolis.com muestra como «TBC». La columna y el backend ya admiten `TBC` y `S/C`. | El frontend muestra «TBC» en gris con «Clasificación por confirmar». Falta corregir los datos (lista abajo). |
| Sinopsis como en cinepolis.com | La ficha ya tenía sinopsis, dirección y reparto, pero no había forma de verla sin salir de la página, ni formatos, idiomas o tráiler. | «Ver sinopsis» en las tarjetas (inicio, cartelera, próximos estrenos y «En otros días») abre `SynopsisDialog` (vive en `App`, se abre con `showSynopsis(slug)`): cartel, clasificación, duración, género, estreno, sinopsis, dirección, reparto, salas, proyección e idiomas, con «Ver horarios» y «Ver tráiler». La ficha de película suma salas, proyección, idiomas (`Movie.languages`) y «Ver tráiler». `TrailerDialog` reproduce con sonido y, si el navegador no puede mostrar el video (HEVC), lo explica. Todo sale de `GET /peliculas/{id}`, sin cambios en el backend. |
| Tarjetas del inicio | Sin cine elegido, el número de funciones sumaba todos los complejos; VIP aparecía como formato de la película; 3D podía quedar fuera por el límite de tres etiquetas. | Sin cines elegidos solo se muestran los formatos. VIP ya no se muestra (es el tipo de cine). Se muestran todas las etiquetas, con 3D al final. |
| 3D en el selector y el buscador | Los formatos de cada cine solo incluían el tipo de sala. | `complexFormatsOf` agrega la proyección 3D (el 2D se omite porque lo tienen todos): experiencias, después 3D y Tradicional al final. |
| Portada del Club | Conservaba el fondo oscuro anterior. | Fondo blanco con borde, línea superior azul y texto negro. |
| Experiencias del inicio | Eran tarjetas informativas. | Cada una abre el selector con solo los cines que tienen ese tipo de sala y lleva a `/cartelera?sala=…`. VIP incluye los complejos VIP. |

**Películas con «A» en la base y «TBC» en cinepolis.com** (1 de diciembre de 2026): Avengers: Doomsday, Avengers: Doomsday Infinity Vision, Duna: Parte Tres, FLYWHEEL: Vida con propósito, Last Christmas: Otra Oportunidad Para Amar, El Descanso, Realmente Amor, Operación Regalo, El Grinch y BTS WORLD TOUR «ARIRANG» IN JAKARTA: EN VIVO.

**Tráileres en HEVC** (`pelicula_id`): 698, 708, 1030, 1060, 1125 y 1126. **Muy pesado:** 1051 (4K, 403 MB). **Índice al final del archivo** (tardan más en empezar): 795, 883, 1030, 1045, 1051, 963, 1060 y 1039.

## Promociones al cobrar (rama `Electrodynamix`, 9 de diciembre)

Las promociones del contrato v1 (`promocion` con sus reglas, `promocion_formato`, `folio`) ya se aplican en la compra. Gestión las captura; la web decide cuáles aplican y cobra el descuento. Los precios se guardan de lista: el descuento va aparte en `venta.descuento_total` y en `detalle_venta_promocion` (`monto_descuento`, `folio_id`).

| Parte | Dónde | Qué hace |
|---|---|---|
| Motor | `Application/Ordenes/MotorPromociones.cs` (sin base; pruebas en `tests/ClubRace/PruebasPromociones.cs`, `--solo-dulceria`) | Ofrece solo las de la función (día, horario, tipo de sala y formato); oculta las de nivel sin sesión; bloquea con motivo (nivel menor, faltan asientos, cupo, folio, tarjeta, no combinable); cada promoción toma los primeros asientos libres en el orden en que se eligieron. |
| Cotización | `POST /api/v1/ordenes/promociones` | Solo lee. Devuelve cada promoción (`disponible`, `aplicada`, `bloqueada` y `motivo`), el descuento por asiento y de dulcería, los folios escritos y la terminación de la tarjeta. |
| Compra | `POST /api/v1/ordenes/checkout` con `promociones`, `folios`, `tarjetaPromocion` | Vuelve a evaluar con la cuenta del socio y los folios bloqueados (y la tarjeta con un candado por huella). Si una promoción ya no aplica completa, responde 409. Suma los usos del folio y lo marca «usado» al llegar al máximo. |
| Mastercard (simulación) | `POST /api/v1/ordenes/tarjeta-promocion` | Exige los 16 dígitos, prefijo Mastercard y dígito verificador. Responde una credencial cifrada (30 min) y la terminación. El número no se guarda: `pago.respuesta_proveedor` lleva `tarjetaPromocion` (terminación) y `huellaTarjeta` (HMAC, clave `Promociones:ClaveTarjetaBase64`; en desarrollo una fija). Una promoción es «Mastercard» si tiene un folio `Mastercard2x1` activo. |
| Puntos | `ServicioOrdenes.PuntosParciales` | Primero las promociones: un boleto paga con puntos su precio con descuento; uno gratis por promoción no se paga con puntos. Se abona sobre lo pagado con dinero. |
| Frontend | `features/checkout/PromotionsPanel.tsx` | Arriba de «Selecciona tus boletos», del pago y del pago de dulcería: aviso para iniciar sesión en el Club, folios (Folios, Cinepass) y Mastercard, avisos de incompatibles y contadores. Tocar una bloqueada muestra el motivo. Los asientos que toma una promoción no cambian de tipo. El resumen, el carrito, el comprobante y la compra muestran cada promoción con su descuento. |

**Criterios provisionales** (el contrato no los define; pedirlos al encargado de la base):

1. 2×1: toma pares de asientos y el más barato del par sale gratis. En dulcería, pares del mismo producto.
2. Porcentaje, precio fijo y monto fijo: por boleto (o por pieza en dulcería).
3. «Ambos» con porcentaje o monto fijo: una sola vez sobre toda la compra (boletos y luego alimentos).
4. Producto gratis: descuenta una pieza de ese producto si está en el pedido (no lo agrega solo).
5. Nivel: el del socio o uno superior, ordenados por `visitas_min_semestre` (no por `nivel_id`).
6. Cupo: usos (`cantidad`) en ventas pagadas del periodo; la semana empieza el lunes y el semestre es enero-junio o julio-diciembre. Una promoción con cupo pide sesión del Club, salvo las de Mastercard, que cuentan por tarjeta.
7. Horario: `hora_inicio_min` y `hora_inicio_max` se comparan con la hora de inicio de la función (en dulcería, con la hora actual), incluidos los extremos.
8. Cancelar una compra no devuelve el uso del folio: la web aún no cancela en línea.

Además: los folios de compra y de refill se guardan como `'Compra'` (antes `'Cinepass'`); la página de promociones y el refill ignoran las pausadas (`activo`), y la página marca «Solo en taquilla» con `aplica_en_linea`.

## Revisión del 7 de diciembre (rama `clubstep`)

El encargado del backend autorizó cambios en la API; la base no se modificó (solo consultas de lectura).

| Punto | Cambio |
|---|---|
| Carrusel | Hasta 8 diapositivas: primero los anuncios de `banner_promo` (los da de alta gestión) y después las películas, con prioridad a los estrenos que vienen y luego a las de más funciones. Los anuncios dejan lugar al menos para 4 películas. |
| Favoritos en Alimentos | Con sesión de socio: categoría «Favoritos» (después de «Todo»), su sección al inicio de «Todo» y, dentro de cada categoría, los favoritos antes que los demás. |
| Puntos del Club | Cada boleto se paga completo con puntos, por separado (precio más lentes 3D); en alimentos se usa la parte que se quiera. El cargo por servicio y lo demás se pagan con tarjeta; si los puntos cubren todo, la compra queda pagada con puntos. Backend: `PagoCompra.puntosAsientos` y `puntosDulceria`; la venta guarda un pago «Club» y otro con la forma de pago elegida, un canje en `detalle_puntos` y abona puntos solo por lo pagado con dinero. |
| Imágenes de productos | Las fotos (~414 × 268 px) se muestran completas (`contain`, sin recorte) y a la mitad de su tamaño, sin el zoom que las pixelaba. |
| Barra de fechas | Solo los días con funciones (de los cines mostrados o de la película). |
| Tráileres de YouTube | Se reproducen con el reproductor incrustado (`youtube-nocookie.com`), en la ventana «Ver tráiler» y de fondo en el carrusel (sin sonido y en bucle). La CSP de nginx permite ese marco y los tráileres de `tickets-static-content`. |
| «En otros días» y «Próximamente» | «En otros días»: películas ya estrenadas sin funciones el día elegido. «Próximamente» (`GET /peliculas/proximamente`): películas cuya primera función de todas es de un día futuro; ya no entran las que nunca tuvieron funciones. |
| Inactividad | En todo el sitio. Tras 8 minutos sin interacción aparece el aviso con 2 minutos de cuenta regresiva (10 en total); «Continuar» lo reinicia. En cero se liberan los asientos, se vacía el carrito, se cierra la sesión del Club y se muestra «Tu sesión terminó» con botón al inicio. La actividad se comparte entre pestañas (`cp-last-activity`) y cuenta usar un reproductor incrustado o un video con sonido. |
| Lentes 3D | `complejo.cargo_lentes_3d` por boleto en funciones 3D e IMAX 3D (`CargoLentes`). `GET /funciones/{id}/asientos` lo envía (`cargoExtra`, `conceptoExtra`); el checkout lo suma al total, lo guarda en `detalle_venta_boleto.cargo_extra`/`concepto_extra` y `venta.cargo_extra_total`, y el comprobante lo muestra. Si el complejo tiene 0, no se cobra. |

Segunda parte (8 de diciembre):

| Punto | Cambio |
|---|---|
| Cines favoritos | En el selector de cines (también el de la Dulcería), las ciudades con algún cine favorito van al inicio (por nombre) y, en cada una, sus favoritos antes que los demás cines. En el buscador del encabezado, los favoritos van primero. |
| QR que cambiaba | La API cifraba el folio con DataProtection en cada consulta (otro QR cada vez) y el frontend volvía a consultar el comprobante al regresar a la pestaña. Backend: `GeneradorQr` emite `Q2.{folio}.{firma HMAC-SHA256}`, siempre igual para la misma compra (clave `Qr:ClaveBase64`, obligatoria fuera de `Development`); los lectores siguen aceptando el formato anterior. Frontend: el comprobante confirmado no se vuelve a pedir al enfocar la pestaña. |
| Imagen de la ventana de producto | Se mostraba a todo lo ancho con `cover` (estirada y recortada). Ahora va completa (`contain`), a la mitad de su tamaño. |
| Especiales y Coleccionables | Fuera del menú, sus rutas y páginas. `/especiales` redirige a `/cartelera?categoria=events` y `/coleccionables` a `/dulceria`. |
| Combos por pasos | Todo combo abre en «Tu combo»: lo que incluye (agrupado por producto, según el título de cada regla), con «Editar» por producto e «Incluido» si no hay nada que elegir; se agrega tal cual o con «Personalizar paso a paso» (un paso por producto con opciones). «Atrás» deshace lo cambiado en el paso actual; «Cancelar», lo cambiado al editar un producto. El último paso agrega al carrito. |

| Promociones de la base | Backend: `GET /api/v1/contenido/promociones?complejoId=…` lee `promocion` (vigentes hoy, hora de México; generales o de los cines indicados por `promocion_complejo`; sin cines, solo las generales), con el nivel del Club si lo tiene. Frontend: `/promociones`, el menú de Promos y la compra la usan (con los cines elegidos o el cine de la función); son informativas (`appliesOnline: false`). Cada tarjeta tiene `id="promo-{id}"`: `/promociones#promo-{id}` baja hasta ella y la resalta, y avisa si ya no está vigente. Se quitó la tarjeta fija «Puntos Club»; con una API sin el endpoint se muestra la de «2×1 los martes». |

**Pendiente:** reiniciar la API con este backend (la que corre es anterior: sin lentes, sin pago parcial con puntos y con la regla anterior de Próximamente). El cargo por lentes no se guarda en `detalle_carrito` al apartar: se calcula en la cotización, que es la que valida el total.

## Club Cinépolis y revisión del 6 de diciembre (rama `club-test`)

| Punto | Causa | Cambio |
|---|---|---|
| El contador de inactividad no avanzaba en otra pestaña | El navegador frena los temporizadores de una pestaña oculta y, al volver, el primer movimiento del mouse reiniciaba la cuenta. | La inactividad se mide con el reloj. Al volver, si ya pasaron 5 minutos sale el aviso con el tiempo restante; si pasaron 15, la compra expira. |
| M&M's® a $0 | Portada en $0 con el sabor obligatorio de $40. | «Desde» es la combinación válida más barata (`fromPriceCents`), también para ordenar y en el menú. |
| «Tu pedido» vacío | Solo decía que estaba vacío. | Cine (con «Editar»: si hay alimentos de otro cine, se confirma vaciar el carrito), «Hoy, <fecha>», alimentos y totales en $0. |
| Funciones de otro día | Se ofrecían alimentos. | Regla del mismo día (`sameDay.ts`): sin paso «Alimentos», con aviso; los alimentos que ya había pasan al carrito de dulcería. El backend aún no valida esta regla. |
| Menú superior | — | Películas, Alimentos, Club Cinépolis, Promos, Especiales (`/especiales`: `es_especial` o categoría Evento) y Coleccionables (`/coleccionables`: categoría «Promocionales»). Ayuda queda en el pie y en el menú del celular. |
| Asiento soltado que se veía ocupado | No se reprodujo en el simulador. | El mapa se vuelve a leer del servidor solo al confirmar los asientos y al confirmar los tipos de boleto; mientras se elige, cambia con los avisos del hub. |
| Asientos ocupados antes de confirmar | Cada clic apartaba el asiento en el servidor. | Tocar solo marca el asiento en el navegador; se aparta al pulsar «Confirmar asientos» (`confirmSeats`), donde se avisa si alguien lo tomó antes. |
| Dulcería sin cine | El menú de cada cine tarda de 8 a 20 s y se esperaba a los 17 cines tradicionales. | El catálogo aparece con el primer cine que responde y se completa con los demás («Cargando el menú de más cines…»). Con un cine VIP elegido se muestra su menú. |
| «Tu pedido» con el cine anterior | Al vaciarse, el carrito conservaba su cine. | Vacío, sigue al cine elegido; con alimentos de otro cine lo avisa. |
| Código de verificación | Se validaba al final del registro. | `POST /auth/codigo/verificar` (nuevo en el backend) lo comprueba sin usarlo en cuanto se escribe, reinicia su vigencia de 5 minutos y avisa si el correo ya es socio («Entrar con este código»). Con una API sin el endpoint, se valida al final como antes. |
| Club | — | Página con la información de la página pública (portada, tutorial, niveles, reglas, tabla de beneficios y preguntas), con el estilo del resto del sitio. El menú del Club es un carrusel de beneficios (sin tarjeta de la página: se abre con el enlace del menú). |
| Acceso | — | El botón de usuario abre «Inicia sesión», «Crea tu cuenta» o «Vincular cuenta». Registro: correo, código (comprobado al escribirlo), tarjeta digital o física y datos. Si el código vence mientras se llenan los datos, se vuelve a pedir sin perderlos. |
| Socio | — | Menú del botón de usuario (puntos, nivel, barra de visitas y secciones) y `/mi-cuenta/:seccion`: información personal, Club (tarjeta con QR y movimientos), compras activas y pasadas, favoritos, métodos de pago y ajustes. |
| Favoritos | — | Corazón en el selector de cines y en los productos; sin sesión de socio se avisa y se abre el acceso. |

**Pendiente en el backend** (hoy el frontend lo resuelve así):
- `POST /auth/vincular` (vincular tarjeta física): no existe; con la API real se avisa que no está disponible. El simulador lo implementa.
- `/auth/registro` no guarda género, código postal ni celular; el frontend los envía (`genero`, `codigoPostal`, `telefono`) y los conserva en el navegador.
- El usuario Club que pide el registro se genera a partir del correo.
- Favoritos, tarjetas guardadas (solo alias, marca, últimos 4 dígitos y vencimiento) y ajustes viven en el navegador (`cp-club-member-data`).
- No hay endpoint de movimientos de puntos (`detalle_puntos`); se deducen de las compras.

## Revisión del 3 de diciembre (rama `pruebas-ux`)

El encargado del backend autorizó cambios en la API; la base no se modificó (solo consultas).

| Punto | Causa | Cambio |
|---|---|---|
| Reparto con fotos en la sinopsis | `persona` no guarda fotos y solo 49 películas tienen reparto. | Fila de reparto con foto (iniciales si no hay) en `SynopsisDialog`. Las fotos llegarán cuando exista `persona.foto_url`. |
| Próximamente incompleto y filtrado por cine | La API solo listaba películas con funciones y la página usaba los cines elegidos. | Backend: `GET /api/v1/peliculas/proximamente` (películas que nunca tuvieron funciones con cartel, en preventa o con su primera función después de mañana, sin repetir títulos). Frontend: catálogo completo de todos los cines, con buscador y tandas de 40. Inicio y menú desplegable usan el mismo catálogo. La ficha de una película sin funciones trae categoría y banner. |
| Solo «Admisión General» | La base marca como promocionales «Niños», «Tercera Edad» y los tipos de 3D y 4DX, y el backend excluía los promocionales. Las funciones 3D y algunas 4DX/Macro XE no tenían ningún tipo de boleto. | Backend (`AsientoRepository`, `TransaccionOrden`): se ofrecen todos los tipos con precio en `precio_boleto` para ese cine, formato y sala. Una función 2D ofrece Admisión General, Niños y Tercera Edad; una 3D, sus tres tipos de 3D. |
| Vencimiento solo por inactividad | El apartado vencía a los 7 minutos sin importar la actividad. | Backend: `RenovarApartado(funcionId)` en el hub (renueva la fecha de expiración del carrito de la conexión). Frontend: `InactivityGuard` renueva cada minuto; a los 5 minutos sin actividad muestra la ventana con 10 minutos de cuenta regresiva y «Continuar compra»; en cero vacía el carrito y muestra «Tu sesión expiró» con botón al inicio. Se quitaron los contadores de la compra y del carrito. |
| «Tu pedido» distinto en la Dulcería y el carrito | Cada pantalla armaba su propio resumen. | `OrderHead` (cartel, clasificación, cine, fecha, sala y asientos) en el resumen de compra, la Dulcería y el carrito. La compra guardada ahora incluye cartel, color, clasificación y fecha. |
| Una sola orden | Los alimentos agregados antes de los boletos quedaban en otro carrito; los promocionales nunca entraban en la compra. | Al apartar asientos, los alimentos del carrito de ese cine pasan a la compra. Con boletos, todo lo que se agrega en la Dulcería va a esa compra, promocionales incluidos (también en el paso de alimentos). |
| Alejar y pantalla completa | El acercamiento iba de 100 % a 150 %. | 50 % a 150 %, «Ajustar al ancho» y pantalla completa (del navegador o, si no la permite, una capa que cubre la ventana; Esc la cierra). |
| Asientos en tiempo real | Se apartaban hasta «Confirmar»; al desmarcar no se liberaban. | Cada clic aparta el asiento; el carrito se actualiza al instante. Un asiento desmarcado sigue apartado para el cliente (se ve libre para él) y se libera al elegir otro, al salir del paso de asientos o al ocultar la pestaña. El hub libera antes de apartar, para cambiar un asiento con el máximo elegido. |
| Ver solo un cine de la barra | Tocar el cine abría el selector. | `focusedComplexId` y `viewComplexIds` en el almacén: inicio, cartelera y película muestran solo ese cine hasta tocarlo otra vez; los cines guardados no cambian. |
| Carrusel administrable | Solo mostraba 5 películas. | Backend: `GET /api/v1/contenido/banners?complejoId=…` (tabla `banner_promo`). Frontend: primero los anuncios vigentes y después las películas. |
| Tráileres que se quedaban en imagen fija | La diapositiva cambiaba cada 8 s, lo mismo que el tiempo para arrancar: los tráileres grandes nunca se veían. Además, con «efectos de animación» desactivados en Windows (`prefers-reduced-motion`) no se reproduce video de fondo. | La diapositiva espera mientras el tráiler carga (hasta 12 s) y dura 25 s mientras se ve; el video aparece con un fundido sobre la imagen. Botón «Ver tráiler» en el carrusel (con sonido, también con animaciones desactivadas). |
| Tarjeta 3D en Experiencias | — | Abre el selector con los cines que tienen funciones en 3D y lleva a `/cartelera?proyeccion=3d`. |
| Íconos de las opciones | La API no enviaba `modificador_opcion.imagen_url` (9 675 de 9 864 opciones lo tienen). | Backend: `imagenUrl` en cada opción de `GET /dulceria`. Frontend: ícono de 32 px junto a cada opción. |
| «Ver sinopsis» al elegir horario | — | Botón junto a «Ver tráiler» en la ficha de la película. |
| Opción obligatoria vacía | Se podía quitar el único sabor elegido. | La última opción de una regla obligatoria no se puede quitar; se cambia eligiendo otra. Las reglas obligatorias sin opción gratuita empiezan con la más barata. |

Verificación: backend probado en un puerto aparte contra la base (solo lecturas: banners, próximamente, tipos de boleto, íconos). El apartado por clic, la renovación, la orden única y la inactividad se probaron con el simulador y con pruebas automáticas, para no crear apartados en la base compartida.

## Revisión del 3 de diciembre, segunda parte (rama `pruebas-ux`)

| Punto | Causa | Cambio |
|---|---|---|
| Barra de cines se ocultaba | No era fija. | `position: sticky` bajo el encabezado; `--bar-height` desplaza lo demás que es fijo (filtros, «Tu pedido», resumen). |
| Próximamente | En el inicio desapareció porque la API en ejecución no tenía `/peliculas/proximamente` (404). | `UpcomingRow` en el inicio y en la ficha de la película. Si el endpoint no existe, se usa la regla de la cartelera. |
| Asientos que seguían ocupados | Al salir de la compra, el mapa cerraba la conexión con la sala si ya no quedaba ningún apartado registrado, mientras las órdenes de liberar seguían en camino: se perdían y los asientos quedaban ocupados hasta vencer. | El hub espera a que terminen las operaciones de apartado antes de cerrar (`tracked`, `inflight`) y olvida el apartado después de liberar. Backend: `OnDisconnectedAsync` libera los asientos de la conexión al cerrarse. Prueba con conexión lenta en `hub.test.ts`. |
| Dos clics rápidos desmarcaban el segundo asiento | Al responder el servidor por el primero, se dejaban marcados solo los asientos de esa respuesta. | Solo se quitan los asientos pedidos que el servidor rechazó. |
| Editar el asiento desde «Tu pedido» | — | Las etiquetas de asientos y «Editar» llevan a la selección de asientos de esa función (en la compra, al paso de asientos). |
| Varias versiones de «Tu pedido» | El carrito, la Dulcería y la compra tenían su propio contenido. | `OrderPanel` en el carrito y la Dulcería; la compra usa `OrderHead` y `SeatRows` (boletos con tipo, precio, editar y quitar) y muestra los alimentos en todos los pasos. |
| Aviso de inactividad | Era una ventana pequeña en una esquina. | Ventana modal al centro: el resto de la página queda inerte; solo «Continuar compra». |
| Carrusel sin anuncios | La API en ejecución no tenía el endpoint y la base solo tiene 2 anuncios vencidos. | 4 anuncios fijos provisionales (dulcería, 2×1 los martes, Club, próximamente) mientras la base no tenga vigentes. |
| Sin íconos en las opciones | La API en ejecución era la versión anterior. | Con la API nueva llegan; las opciones con ícono se muestran como tarjetas verticales. |
| Quitar boletos borraba los alimentos | — | Los alimentos pasan al carrito de dulcería del mismo cine (`keepItemsInCart`), desde el carrito, la Dulcería o la compra. |
| «Ver sinopsis» en la ficha | Redundante sin fotos del reparto. | Se quitó; sigue en las tarjetas. |
| «Tu pedido» seguía distinto en la compra | La compra usaba su propio resumen (tarjeta gris con las líneas de la cotización) y solo compartía piezas con el carrito. | `TicketOrderView`: una sola vista para carrito, Dulcería y compra. En la compra solo cambian el total (el del servidor, con promoción y cargo) y los botones del paso; el panel se desplaza por dentro con los botones pegados abajo. El carrito se titula también «Tu pedido». |
| Filtros que desaparecían | Las opciones salían solo de las funciones del día. | `knownOptions`: tipos de sala y proyecciones de los cines que se muestran (`viewFormats`: el destacado, los elegidos o todos si no hay; más 2D) e idiomas Español y Subtitulada siempre aparecen; sin funciones quedan desactivadas. |

## Simulador (fase 1 de la refactorización)

El borrador traía un contrato propio (modo `http`, `adapters/http`, esquemas zod, `adapters/realtime` y un simulador de ese contrato), unas 2,500 líneas que el backend del equipo no usa. Se quitaron.

Ahora `createCinepolisAdapters` recibe el transporte:

- **`cinepolis`:** `fetch` y una conexión SignalR real (`connectTo(hubUrl)` en `hub.ts`).
- **`mock`:** el `fetch` y la conexión falsos de `src/mocks`, que atienden las mismas rutas, los mismos Problem Details y los métodos `UnirseAFuncion`, `SeleccionarAsiento`, `LiberarAsiento` y `ObtenerTokenReserva`.

Así el modo sin backend ejercita el mismo cliente, hub, conversores y cálculo de precios que el real. El simulador imita también lo que la API hace distinto al borrador: apartados ligados a la conexión (7 minutos), credencial de reserva de 6 minutos, 409 si cambia el total y el código OTP que se gasta aunque el correo no tenga cuenta. Para mostrar el código en pantalla, `/auth/codigo` del simulador agrega `codigoDesarrollo`; la API real responde 202 sin cuerpo.

El simulador también calcula el Club como lo haría la base: `/club/perfil` toma el saldo de los abonos menos los canjes del socio, las visitas de los días con función del semestre y el nivel según `CLUB_LEVELS`. El checkout abona `round(Subtotal × porcentaje / 100, 2)` y, con `formaPago: "Puntos"`, responde 409 si el saldo no cubre el total o si la compra no tiene socio.

Diferencias con el simulador anterior:

- El pago ya no ofrece "aprobar" o "rechazar": la API no tiene pasarela y el simulador tampoco.
- Los avisos de asientos no viajan entre pestañas: cada pestaña es un cliente distinto, como con el servidor real. Otro cliente simulado aparta asientos al azar mientras la sala está abierta.
- La cancelación y las promociones en línea no existen en la API, así que tampoco en el simulador.

## Correspondencia con la API

| Puerto del borrador | API del equipo |
|---|---|
| `bootstrap` | `GET /ciudades` + `GET /complejos` |
| `listMovies`, `listScreenings` | `GET /cartelera?complejoId&fecha`. Una sola consulta sin `complejoId` cuando se ven todos los cines. Caché de 2 minutos. |
| `getMovie`, `listScreeningDates` | `GET /peliculas/{id}`. El slug lleva el id: `970-ebenezer-...`. Sin película, `listScreeningDates` usa la misma consulta de `/cartelera`. |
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
| `club.getProgram` | No hay endpoint. Niveles de referencia de `content.ts`. |
| `club.getMembership` | `GET /club/perfil` con sesión, más las compras del socio para los movimientos. |
| Pago con puntos | `POST /ordenes/checkout` con `formaPago: "Puntos"`. |

## Verificado

- `npm run check`: lint, tipos, 74 pruebas en 14 archivos y compilación. (Antes de la fase 1 eran 88; las que se fueron probaban el contrato y el cliente HTTP eliminados.)
- En modo `mock`, en el navegador: cartelera, sala con tiempo real, apartado con temporizador de 7 minutos, total ($150 + $6 de cargo), pago y comprobante, también al recargar.
- En modo `mock`, las mejoras de `mejoras-react`:
  - Pantalla de carga con el logotipo animado, logotipo nuevo en el encabezado y secciones por categoría en la dulcería.
  - Alta Club desde `/club`: Mi cuenta muestra «Entra a tu Club» y, al crear la cuenta, regresa a `/club` con la tarjeta, el QR, el nivel Fan y 0 puntos.
  - Dos compras de dulcería de $474 con tarjeta abonaron 23.7 puntos cada una. Con 47 puntos, un chocolate de $35 se pagó con puntos (el formulario oculta la tarjeta). El saldo quedó en 12 y los movimientos muestran −35, +23.7 y +23.7.
  - Con 0 o 23 puntos, la casilla de puntos queda deshabilitada y dice cuántos se necesitan.
  - En 375 px, sin desbordes, y sin errores en consola.
- En el navegador, contra la API y Kong locales:
  - Inicio con carrusel y cartelera reales (30 películas, 19 complejos).
  - Selector de cines por ciudad y ficha de película con fechas y horarios.
  - Mapa de sala en tiempo real y apartado de un asiento con el temporizador de 7 minutos.
  - Tipo de boleto con cargo por servicio, dulcería real (116 productos) con personalización y total cotizado ($95 + $133 + $6 = $234), hasta el formulario de pago.
  - Al salir, el asiento volvió a quedar `disponible` en la base.
  - Recarga directa de `/compra/{id}`, Dulcería, Mi cuenta y Promociones, también en 375 px.
  - Límite de sabores en Palomitas: Jumbo admite 2; Para llevar, 4. Al volver de Para llevar a Jumbo se conservan los 2 primeros sabores. Precio: $133 + $29 = $162, porque se cobra solo el sabor extra más caro.
  - Barra de fechas del 28 de noviembre al 29 de diciembre en Cinepolis La Florida, con 10 días sin funciones deshabilitados. El 16 de diciembre muestra Avengers: Doomsday y Duna: Parte Tres, que antes no aparecían. La ficha de Duna abre en su primera fecha, el 15 de diciembre, también en 375 px.
  - Dulcería con las 47 imágenes del complejo cargadas, en escritorio y en 375 px.
  - Sin errores en consola.
- **Sin verificar:** pagar (registraría una venta real en la base compartida), y el inicio de sesión y el alta de Club de punta a punta (escriben en `otp_verificacion` y en socios). El alta se probó con pruebas de componente.
- **Club sin verificar contra la API real:** la base compartida no respondía (probablemente requiere la VPN), así que `/club/perfil`, el abono y el pago con puntos solo se probaron con el simulador y las pruebas.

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
7. **Formatos por complejo.** `Complex.formats` llega vacío. El buscador toma los formatos de las películas; el filtro por formato del selector de cines sigue sin opciones.
8. **Categorías de película.** Las 30 películas tienen `categoria = 'Cartelera'` y ninguna función tiene `es_preventa`. Por eso "Estreno", "Preventa" y "Próximamente" salen vacías, y una película que empieza en dos semanas aparece como "En cartelera". Se corrige con los datos de `pelicula.categoria` y `funcion.es_preventa`.
9. **Club.**
   - **Saldo y visitas.** El checkout lee `cuenta_club.puntos_acumulados` y solo inserta en `detalle_puntos`. En el repositorio nada actualiza `puntos_acumulados` ni `visitas_semestre_actual`. Si la base no tiene un trigger que lo haga, el saldo y el nivel no cambian al comprar, aunque los movimientos sí aparezcan. Hay que confirmarlo en la base.
   - **Niveles.** Un `GET /club/niveles` con `nivel_club` evitaría la copia de `content.ts`.
   - **Movimientos.** Un endpoint con `detalle_puntos` daría el historial completo. Hoy se reconstruye con las 20 compras más recientes.
   - **Beneficios.** Precios especiales, descuentos y 2×1 por nivel no se aplican al cobro.
10. **Apartado ligado a la conexión y carrito.** Con el carrito persistente, recargar la página pierde los asientos (y los alimentos de esa compra). Ligar el apartado a la sesión o a un token, en lugar del `ConnectionId`, lo resolvería.
11. **Códigos promocionales de alimentos.** El campo existe en la compra; falta que la API valide códigos y devuelva el descuento.

### Del frontend

1. ~~**Código QR del comprobante.**~~ **Resuelto.** La API entrega `qrPayload` protegido con DataProtection (unos 155 caracteres), y el generador local de QR (versión 3) solo admitía 53 bytes: la página del comprobante se caía. El simulador lo descubrió porque imita esa longitud. Ahora `shared/lib/qr.ts` usa `qrcode-generator` 2.0.4 (MIT, sin dependencias, genera en el navegador), que elige la versión según el largo. Si un texto no cupiera en ningún QR, `QrCode` muestra un aviso en lugar de romper la página.
2. ~~**Imágenes de productos.**~~ **Resuelto** (ver «Cambios fuera del adaptador»). Queda una decisión de equipo: las URLs apuntan al servidor de contenido real de Cinépolis. Si cambia o bloquea esas direcciones, las tarjetas vuelven a la inicial; para no depender de él habría que copiar las imágenes a un almacenamiento propio.
3. **Tamaño de la cartelera completa.** Sin cines elegidos, el inicio pide la cartelera de todos los complejos (unos 1.5 MB y 1.6 s en local). Conviene un endpoint de películas sin horarios o paginación.
4. **Datos de la compra.** La compra recuperada no trae clasificación, tipo de sala, proyección ni idioma, porque `BoletoTicket` no los incluye.
5. ~~**Días de cartelera.**~~ **Resuelto** (ver «Cambios fuera del adaptador»). La barra de fechas llega hasta la última función que publica la API.
