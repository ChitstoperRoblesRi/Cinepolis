# Reporte de revisión: integración backend + frontend

**Rama revisada:** `feat/migracion-nuevo-frontend` (último commit `3de63 feat(frontend): Integrar nuevo frontend`)
**Rama con correcciones de ejecución:** `fix/ejecucion-local`
**Fecha:** 28 de noviembre de 2026

Este documento separa lo que **ya se corrigió** (lo que impedía ejecutar o colaborar en el proyecto) de lo que **queda pendiente** para decidir en equipo. Los pendientes están ordenados por prioridad.

---

## 1. Correcciones aplicadas en `fix/ejecucion-local`

| # | Problema | Efecto | Corrección |
|---|---|---|---|
| 1 | Las carpetas `bin/` y `obj/` de los cuatro proyectos .NET estaban versionadas (334 archivos) y no existía un `.gitignore` en la raíz. | Cada `dotnet build` modificaba archivos versionados, lo que bloqueaba `pull`, `checkout` y `merge` y generaba conflictos binarios entre integrantes. | Se agregó un `.gitignore` en la raíz (`bin/`, `obj/`, `.vs/`, `*.user`, `node_modules/`, `frontend/dist/`, `*.local`) y se sacaron del índice los 334 archivos con `git rm --cached`. Los archivos locales no se borraron. |
| 2 | `CorreoOtp` lanza `InvalidOperationException("Falta Smtp:Host.")` si no hay SMTP. | En un equipo nuevo, solicitar código, registrarse e iniciar sesión en Club respondían 500. | Nueva clase `CorreoOtpDesarrollo` (Infrastructure/Club). `Program.cs` la registra **solo** cuando el entorno es `Development` y `Smtp:Host` está vacío; escribe el código OTP en el log de la API. Fuera de Development SMTP sigue siendo obligatorio. Se documentó en el README. |

**Verificación realizada**

- `dotnet build CinepolisClone.sln -warnaserror` sobre una copia limpia (sin bin/obj): 0 advertencias, 0 errores.
- Arranque de la API en `Development` con una cadena de conexión inalcanzable (para no escribir en la base compartida): Kestrel escucha, Swagger responde 200 y `/api/v1/health` responde 503, que es lo esperado sin base de datos. La validación del contenedor de dependencias en Development no reportó errores.
- Frontend: después de `npm ci` (105 paquetes, 0 vulnerabilidades), `npm run build` (`tsc --noEmit` + `vite build`) termina correctamente.
- **No verificado:** el flujo OTP de extremo a extremo, porque primero escribe en `otp_verificacion` de la base compartida.

**Paso de entorno, no de código:** si `npm run build` falla con `Could not resolve "@fontsource-variable/inter/wght.css"`, el `node_modules` local está desactualizado. El `package.json` y el `package-lock.json` son correctos; basta con ejecutar `npm ci` en `frontend/` después de cada `pull` que cambie dependencias.

**Al integrar la rama:** después del merge, cada integrante verá los archivos de `bin/` y `obj/` como eliminados del repositorio, pero seguirán en su disco. Si alguien tiene cambios locales en esos binarios, conviene descartarlos (`git checkout -- backend`) antes de hacer `pull`.

---

## 2. Pendientes para el equipo

### Prioridad crítica (seguridad)

**2.1 Contraseña de la base de datos expuesta en el repositorio.**
`backend/Cinepolis.API/appsettings.Development.json` contiene la cadena de conexión completa a la base compartida, con usuario y contraseña. Además había copias dentro de los `bin/` versionados. Aunque ya no se versionen los `bin/`, la contraseña sigue en el historial de Git.
- **Acción:** rotar la contraseña del usuario de la aplicación cuanto antes.
- Mover la cadena a `dotnet user-secrets` (el proyecto ya tiene `UserSecretsId`) o a la variable de entorno `ConnectionStrings__CinepolisDb`, como ya describe el README, y dejar en el JSON solo un valor de ejemplo.
- Valorar limpiar el historial (`git filter-repo`) si el repositorio es o será público. Esto obliga a todos a volver a clonar.
- En esta rama **no** se quitó la cadena, para no impedir que el proyecto siga ejecutándose mientras se hace la rotación.

**2.2 El checkout confirma ventas sin verificar ningún pago.**
`ServicioOrdenes` registra la venta y marca los asientos como vendidos sin consultar a un proveedor de pago; `FormaPago` solo se valida contra una lista de textos. Cualquiera puede obtener boletos válidos con un `POST /api/v1/ordenes/checkout` directo.
- Además, el formulario del frontend pide los datos de la tarjeta en la propia página. Eso no debe enviarse a nuestro backend: si se integra un pago real, debe usarse el formulario o la tokenización del proveedor.
- **Acción:** dejar el checkout en estado `pendiente` hasta recibir la confirmación del proveedor (la tabla `pago` ya tiene `estado`, `referencia_proveedor` e `idempotency_key`), o marcar explícitamente el modo demo en la interfaz.

**2.3 Códigos OTP guardados en texto plano.**
`otp_verificacion.codigo` almacena el código tal cual. Quien lea la tabla puede iniciar sesión como cualquier socio con un código vigente.
- **Acción:** guardar un hash (por ejemplo HMAC-SHA256 con una clave del servidor) y comparar en tiempo constante. La columna `varchar(6)` no alcanza para un hash, así que requiere autorización para cambiar el esquema; mientras tanto, documentar el riesgo.

### Prioridad alta (funcionamiento correcto)

**2.4 Las reservas de asientos dependen del `ConnectionId` de SignalR.**
El titular del apartado es `PrefijoReserva + ConnectionId` y la credencial de reserva también se liga a esa conexión. Si el navegador se reconecta (cambio de red, pestaña suspendida, recarga), el usuario pierde sus asientos hasta que venzan (7 minutos) y no puede pagarlos.
- Tampoco escala a varias instancias de la API: no hay backplane (Redis o Azure SignalR) y la conexión vive en una sola instancia.
- **Acción:** usar un identificador de carrito o de sesión propio, emitido por la API y guardado en el cliente, independiente de la conexión.

**2.5 Claves de DataProtection solo en memoria o perfil local.**
`AddDataProtection()` usa la configuración por defecto. Al reiniciar la API o en otra instancia, las credenciales de reserva emitidas dejan de ser válidas (403 en checkout).
- **Acción:** persistir las claves (`PersistKeysToFileSystem` o a la base de datos) y fijar `SetApplicationName`.

**2.6 El límite de asientos por compra solo se aplica en el cliente.**
`SeleccionarAsiento` no limita cuántos asientos puede apartar una misma conexión. Un script puede bloquear una sala completa durante 7 minutos y repetirlo.
- **Acción:** validar el máximo en `AsientoRepository` dentro de la misma transacción y aplicar limitación de peticiones en Kong o en el hub.

**2.7 Checkout sin idempotencia.**
Un doble clic o un reintento de red puede intentar dos ventas. Hoy la segunda falla por los asientos ya vendidos, pero el usuario recibe un error aunque la compra sí se hizo, y la dulcería sin boletos no queda protegida.
- **Acción:** que el cliente envíe una `Idempotency-Key` y el servidor la guarde en `pago.idempotency_key` (ya es `UNIQUE`) para devolver el mismo resultado.

**2.8 Fechas con `LOCALTIMESTAMP` (sin zona horaria).**
Vencimientos de reservas, OTP y validez de funciones dependen de la zona horaria configurada en el servidor PostgreSQL. Si la base está en UTC y las funciones en hora de México, se pueden vender funciones ya iniciadas o rechazar funciones vigentes.
- **Acción:** acordar una zona explícita, por ejemplo `now() AT TIME ZONE 'America/Mexico_City'` o una por complejo, y usarla de forma consistente.

### Prioridad media (mantenimiento)

**2.9 .NET 8 sin soporte.** El soporte de .NET 8 terminó el 10 de noviembre de 2026, así que ya no recibe parches de seguridad. `AGENTS.md` fija .NET 8 como requisito. Hay que acordar con el encargado del proyecto la migración a .NET 10 (LTS) o dejar la excepción documentada.

**2.10 Sin pruebas automatizadas.** No hay proyectos de prueba en el backend ni pruebas en el frontend. Mínimo recomendado:
- pruebas del cotizador de dulcería y de `ServicioOrdenes`;
- una prueba de concurrencia de `AsientoRepository` contra una base de prueba, no la compartida;
- pruebas de componentes del flujo de compra.

**2.11 Dependencias con rangos `^`.** El lockfile mitiga el problema, pero solo si todos usan `npm ci`. Conviene documentarlo y fijar las versiones de las dependencias críticas.

**2.12 `frontend/.env` versionado.** Hoy solo contiene URLs públicas, pero su existencia invita a poner secretos ahí. Se recomienda versionar un `.env.example` e ignorar `.env`.

**2.13 Scripts en `backend/sql/` con estado desconocido.** No hay forma de saber si `corregir_componentes_combos.sql` y `corregir_nombres_tamanos.sql` ya se aplicaron a la base compartida.
- **Acción:** llevar un registro (tabla de control o sección en el README con fecha y responsable) y hacerlos idempotentes.

**2.14 Ejecutar la API local contra la base compartida tiene efectos.** `LimpiezaReservas` corre cada 30 s y libera reservas vencidas en la base compartida. Varios integrantes con la API levantada a la vez compiten por las mismas filas. Se recomienda una base local o de pruebas por integrante para desarrollo.

### Prioridad baja

**2.15 El commit "Integrar nuevo frontend" solo copia piezas visuales.** Se agregaron `BrandMark`, `DateStrip`, `ProductGrid` y `QuantityStepper` con sus CSS Modules, pero la navegación propia y `services/api.ts` siguen igual. El borrador en React (rama `migracion-react` del repositorio de borradores) usa otro modelo de dominio y otro enrutador. No es compatible sin un adaptador nuevo hacia esta API o sin cambios en los contratos del backend; hay que decidir cuál de las dos bases se adopta.

**2.16 Carácter BOM a mitad de `frontend/src/components/Opciones.tsx`.** Quedó después de la primera línea de import cuando se agregó el import nuevo. No rompe la compilación, pero conviene eliminarlo para evitar diffs extraños.

---

## 3. Resumen

| Prioridad | Puntos |
|---|---|
| Corregido | bin/obj versionados, OTP sin SMTP en Development |
| Crítica | 2.1 contraseña expuesta · 2.2 pago sin verificar · 2.3 OTP en texto plano |
| Alta | 2.4 reservas ligadas a la conexión · 2.5 DataProtection · 2.6 límite de asientos · 2.7 idempotencia · 2.8 zona horaria |
| Media | 2.9 .NET 8 · 2.10 pruebas · 2.11 rangos `^` · 2.12 `.env` · 2.13 scripts SQL · 2.14 base compartida |
| Baja | 2.15 compatibilidad del frontend · 2.16 BOM |
