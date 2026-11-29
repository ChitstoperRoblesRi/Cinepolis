# Borrador_Frontend_web

Borrador del sistema web de Cinépolis basado en los prototipos de alta fidelidad: sitio público para consultar cartelera, comprar boletos con asientos en tiempo real y pedir dulcería.

Es solo el **frontend**. Habla con la API del equipo (`backend/Cinepolis.API`) y, para trabajar sin backend, trae un **simulador** que corre en el navegador y responde el mismo contrato que esa API. Cambiar de uno a otro es una línea de configuración, no código.

> Proyecto académico, sin relación comercial con Cinépolis. No usa imágenes ni videos: los carteles son arte generado con degradados.

## Requisitos

- Node.js 24 (ver `.nvmrc`) y npm.
- Docker solo si se quiere construir la imagen de despliegue.

## Uso

```bash
npm ci
npm run dev        # http://localhost:5173 (modo según public/config.json)
npm run check      # lint + tipos + pruebas + compilación (lo mismo que corre CI)
```

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo. |
| `npm run build` | Revisa tipos y compila a `dist/`. |
| `npm run preview` | Sirve `dist/` para revisar la compilación. |
| `npm test` / `npm run test:watch` | Pruebas con Vitest. |
| `npm run lint` / `npm run lint:fix` | ESLint (TypeScript con reglas de tipos y reglas de hooks de React). |
| `npm run typecheck` | `tsc --build` sobre la app, las pruebas y la configuración. |

En modo simulado aparece una franja amarilla: los cobros son ficticios y el código de acceso a "Mi cuenta" se muestra en pantalla. Socios y compras se guardan en este navegador (`localStorage`, clave `cinepolis.simulador`).

## Arquitectura

```
src/
  app/          Arranque, rutas, consultas (TanStack Query), stores (Zustand), layout
  domain/       Modelos y puertos: lo único que conocen las vistas
  adapters/
    cinepolis/  Puertos sobre la API del equipo: cliente REST, hub SignalR, conversores y contenido
  mocks/        Simulador de esa API: fetch y hub falsos (solo se descarga en modo mock)
  features/     Pantallas por flujo: home, billboard, seats, checkout, food, account, content
  shared/       Utilidades (dinero, fechas, HTTP, QR, almacenamiento) y componentes base
```

Decisiones:

1. **Puertos y adaptadores.** Las vistas solo usan las interfaces de `src/domain/ports.ts`. `src/adapters/cinepolis` las implementa sobre la API del equipo; si el backend cambia un nombre, se corrige ahí y nada más.
2. **Un solo adaptador, dos transportes.** `createCinepolisAdapters` recibe el transporte: `fetch` y SignalR reales, o el `fetch` y el hub falsos de `src/mocks`. Lo que funciona simulado ya ejercita el código de producción.
3. **El servidor manda.** El navegador calcula el total con las mismas reglas del backend solo para mostrarlo; lo envía como `totalEsperado` y, si no coincide, la API responde 409 y se pide revisar.
4. **Configuración en tiempo de ejecución.** `/config.json` se lee al arrancar; la misma compilación se promueve entre ambientes.

Más detalle: [../docs/integracion-frontend-borrador.md](../docs/integracion-frontend-borrador.md) (correspondencia con la API, verificación y pendientes). [docs/contexto-proyecto.md](docs/contexto-proyecto.md) y [docs/mapeo-bd.md](docs/mapeo-bd.md) conservan la historia del borrador antes de conectarse a la API.

## Modos

| `apiMode` | Qué usa |
| --- | --- |
| `cinepolis` | La API del equipo. Es el valor de `public/config.json`. El servidor de Vite reenvía `/api` y `/hubs` a Kong (`http://localhost:8000`) o a `VITE_PROXY_TARGET`. |
| `mock` | El simulador del navegador, con datos ficticios de 3 complejos y 6 películas. No necesita backend. |

En un ambiente desplegado no se recompila: el contenedor genera `/config.json` con variables de entorno (`API_MODE`, `API_BASE_URL`, `HUB_URL`, etc.).

## Despliegue

```bash
docker build -t cinepolis-web .
docker run -p 8080:8080 -e ENVIRONMENT_NAME=staging cinepolis-web
```

- Compila con Node 24 y sirve con `nginx-unprivileged` (usuario sin privilegios, puerto 8080).
- `deploy/docker-entrypoint.d/40-runtime-config.sh` escribe `/config.json` al arrancar y rechaza valores inválidos.
- `deploy/nginx/default.conf`: rutas del historial hacia `index.html`, caché de un año para `/assets/*` (con huella), `no-cache` para `index.html` y `no-store` para `config.json`, compresión y `/healthz`.
- `deploy/nginx/security-headers.conf`: CSP, `nosniff`, `frame-ancestors 'none'`, `Referrer-Policy` y `Permissions-Policy`. HSTS lo agrega Kong, que termina TLS.
- Kong enruta `/api/*` y `/hubs/*` al backend y el resto a este contenedor. Al estar en el mismo dominio no hace falta CORS y la cookie de sesión funciona.
- Los mapas de fuentes se generan ocultos y se eliminan de la imagen.

| Variable | Por defecto | Uso |
| --- | --- | --- |
| `API_MODE` | `cinepolis` | `cinepolis` o `mock` (demostraciones sin backend). |
| `API_BASE_URL` | `/api/v1` | Prefijo del API REST. |
| `HUB_URL` | `/hubs/sala` | Hub de SignalR de la sala. |
| `ENVIRONMENT_NAME` | `production` | Nombre visible en registros. |
| `SUPPORT_EMAIL` | vacío | Correo de soporte, opcional. |
| `FEATURE_REALTIME_SEATS` | `true` | Sin tiempo real, el mapa se consulta cada 10 s. |
| `FEATURE_ONLINE_PAYMENTS` | `true` | En `false` suspende los pagos en línea con un aviso. |
| `FEATURE_ACCOUNTS` | `true` | En `false` oculta el acceso por correo. |

CI (`.github/workflows/ci.yml`) corre lint, tipos, pruebas y compilación en cada PR y valida que la imagen compile. Publicar la imagen en un registro queda para el equipo de infraestructura.

## Estado del borrador

Hecho y probado en navegador:

- Inicio con la cartelera de tus cines y barra de fechas; cartelera con fechas, categorías y filtros de selección múltiple (tipo de sala, proyección, idioma, horario) en una columna lateral; película con ficha técnica.
- Buscador en el encabezado: películas, cines (ciudad, nombre y formatos) y formatos; sin texto muestra las 5 más populares y los formatos de todos los complejos.
- Selección de cines de una misma ciudad, cada uno en su burbuja, con buscador por cine o ciudad. Se puede no tener cine: al abrir una película se pide elegirlo.
- Compra completa: mapa con disponibilidad en vivo entre pestañas, apartado con tiempo límite, tipos de boleto, alimentos, pago, boleto con QR.
- Dulcería con folio validado automáticamente, secciones por categoría, carrito por complejo y pago. El mismo catálogo se usa en el paso de alimentos de la compra de boletos.
- Mi cuenta con código de un solo uso, ayuda, páginas legales y 404.
- Club: tarjeta digital con QR, nivel, visitas, saldo y movimientos del socio (de `GET /club/perfil`), y pago con puntos cuando el saldo cubre el total. Probado en modo `mock`; falta probarlo contra la API real.
- Pantalla de carga con el logotipo animado al abrir el sitio y mientras cargan las pantallas.
- Diseño adaptable (barra de acción fija en celular), navegación por teclado del mapa y modales accesibles.

Pendiente o fuera de alcance de este borrador:

- Pasarela de pago real, promociones en línea y cancelación: dependen de la API (ver `../docs/integracion-frontend-borrador.md`).
- Textos legales definitivos, contenido real y carteles con imagen (los campos `posterUrl` ya existen).
- Monitoreo de errores en producción y analítica.
- La imagen de Docker no se ha construido en esta máquina (no hay Docker instalado); CI la valida.
