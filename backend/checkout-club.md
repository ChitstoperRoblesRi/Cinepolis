# Checkout web

## Disponibilidad de dulcería

Configurar `Dulceria:SurtidosWeb` con una entrada por complejo. Cada entrada tiene
`ComplejoId`, `Habilitada` y, opcionalmente, `Productos` con IDs de productos
verificados para venta web. Usar `Habilitada: false` para retirar la venta web de
alimentos en el cine. Si falta la entrada o se omite `Productos`, se conserva
el catálogo disponible del complejo. Para deshabilitar todo el surtido, usar el
indicador explícito y no una lista vacía en la configuración.

`Dulceria:ExclusionesWeb` tiene precedencia. Un ID permitido por la configuración
también debe estar disponible en el catálogo del cine. Consultar el catálogo con
`complejoId` para conocer su surtido web. El checkout aplica el mismo filtro.

## Lectores del cine

Con el esquema de `sql/propuesta_seguimiento_orden.sql` instalado en el entorno de prueba,
enviar POST a `/api/v1/canjes/{complejo}/preparacion`, `/entrega` o `/acceso` bajo la misma
ruta de complejo. Enviar `{ "qr": "…" }` con el contenido del QR digital. Para acceso,
incluir también el `asientoId` del boleto que se presenta.

Configurar secretos de al menos 32 caracteres por complejo y operación, por ejemplo
`Canjes__Claves__12__Entregar` en el servidor. El lector autorizado envía el secreto
en `X-Cine-Key` por una conexión HTTPS. El lector de acceso usa la clave `Acceder`
y el lector de check-in usa `Preparar`. La aplicación responde 204 cuando registra
el paso y 409 cuando no aplica o ya está registrado.

El check-in registra el envío a preparación. El proceso de cocina puede consultar el
registro de preparación. El proyecto todavía no envía comandas a un sistema externo.

El contrato anterior sigue vigente. Los siguientes campos se usan en POST /api/v1/ordenes/checkout.

* Para reintentar, enviar el mismo encabezado `Idempotency-Key` (UUID formato D), el mismo cuerpo y la misma identidad. Guardar la clave antes del primer envío. Una nueva compra requiere otra clave. Si se omite, no se garantiza deduplicación. El proveedor registrado para un pago externo de prueba es `Simulacion`. No enviar datos de tarjeta. Fuera de Development se requiere activar expresamente `Pagos:PermitirSimulacion`.
* Para solicitar Club, enviar un único `beneficioClub` (`lunes`, `martes`, `bienvenida`, `cumpleanos` o `boletos_semestre`), el token de socio y `pago.totalEsperado` con los cargos incluidos. Una configuración ausente o una variante no reconocida produce conflicto y no genera venta.
* Para lunes, configurar `Club:Lunes:PromocionId` con la promoción tipo combo existente y vigente y `Club:Lunes:Ofertas` con las funciones y variantes autorizadas. Cada oferta requiere FuncionId, TipoBoletoId, PrecioPorBoleto y Alimentos (ProductoId, Cantidad, Opciones, PrecioUnitario por línea). La composición de cada variante debe corresponder a dos refrescos Jumbo y palomitas participantes, o al SKU de paquete equivalente. Incluir todos los modificadores cotizados. Los importes desglosados deben sumar el precio publicado para la variante y el complejo antes de cargos. No habilitar funciones o formatos excluidos. No hay tarifas nacionales precargadas.
* Para entregar alimentos VIP con boleto previo, enviar `asientos: []`, `funcionId: null`, complejo, productos y `entregaVip: { folioOrigen, funcionId, asientoId }`. El folio de invitado es confidencial; los boletos ligados a una cuenta requieren al titular. El destino también aparece en el ticket. El registro requiere la tabla descrita en `sql/propuesta_entrega_vip.sql`; este proyecto no la crea automáticamente.

## Visitas con promoción

`Club:PromocionesConVisita` admite una lista de identificadores de promociones verificadas. Por defecto queda vacía. El checkout conserva en el pago simulado la elegibilidad vigente al comprar. Cambiar la lista después no reclasifica ventas anteriores. Para sumar una visita se requiere acumulación positiva de puntos y se cuenta como máximo una por socio y día.

## Refill en mostrador

El lector envía `POST /api/v1/canjes/{complejo}/refill` con el token Bearer del socio, `X-Cine-Key` correspondiente a `Canjes:Claves:{complejo}:Refill` y un cuerpo con `folioOrigen`, `productoId` y `opciones` (lista de IDs, incluso si está vacía). El personal verifica el envase. La API comprueba titular, nivel, complejo, fecha, vigencia de la promoción, presentación y unidades compradas.

Cada entrada de `Club:Refills` especifica `ComplejoId`, `ProductoId`, `PromocionId`, `Opciones` y `Precio` en MXN. Cargar solo variantes y precios verificados para el complejo. Una reposición aceptada crea su propio ticket digital y un pago simulado ligado al ID de venta original. Una reposición no habilita otra. El precio de 20 MXN de las pruebas pertenece únicamente al catálogo ficticio.

## Repetir la verificación aislada

En Windows se requieren PowerShell 7, el SDK de .NET 8, Node.js con el cliente SignalR que usan las pruebas y las herramientas de PostgreSQL en el PATH. Desde la raíz del repositorio ejecutar

```powershell
dotnet build backend/Cinepolis.API/Cinepolis.API.csproj -c Release
dotnet build backend/tests/ClubRace/ClubRace.csproj -c Release
pwsh -NoProfile -File backend/tests/ClubRace/probar-backend.ps1
```

El script usa dos puertos locales libres (55489 y 55490), credenciales efímeras y tres bases de prueba con datos independientes. Ejecuta concurrencia, promociones de Club, refill, compras HTTP, sala por SignalR y lectores QR. Detiene sus procesos y elimina el clúster temporal al finalizar. No requiere la cadena de conexión de `cinepolis_vision`.
