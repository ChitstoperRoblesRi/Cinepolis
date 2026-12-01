# Solicitud a backend: endpoint de banners promocionales

**Para:** equipo de la API
**De:** frontend
**Motivo:** el carrusel del inicio debe promocionar productos y promociones además de películas, como en cinepolis.com (punto 11 de la revisión). Las tablas `banner_promo` y `banner_promo_complejo` ya existen en la base, pero ningún endpoint las publica.

## Qué se necesita

```
GET /api/v1/contenido/banners?complejoId=10&complejoId=11
```

- **Público**, sin sesión, como la cartelera.
- `complejoId` es **opcional y repetible**: el usuario puede elegir varios cines de una misma ciudad. Sin `complejoId`, solo se devuelven los banners con `aplica_todos = true`.

### Banners que debe devolver

Un banner aparece si cumple **todo** esto (fecha de hoy en la zona horaria de México):

1. `activo = true`.
2. `fecha_inicio <= hoy`.
3. `fecha_fin IS NULL` o `fecha_fin >= hoy`.
4. `aplica_todos = true`, **o** existe una fila en `banner_promo_complejo` con alguno de los `complejoId` pedidos.

Sin repetidos. Orden: `fecha_inicio` descendente y luego `banner_id`.

### Respuesta (200)

```json
[
  {
    "bannerId": 3,
    "titulo": "Combo Avengers",
    "imagenUrl": "https://…/banner-combo-avengers.jpg",
    "urlDestino": "/dulceria",
    "fechaInicio": "2026-12-01",
    "fechaFin": "2026-12-31"
  }
]
```

| Campo | Columna | Notas |
|---|---|---|
| `bannerId` | `banner_promo.banner_id` | |
| `titulo` | `titulo` | Se usa como texto alternativo de la imagen, así que debe describirla. |
| `imagenUrl` | `imagen_url` | Imagen horizontal; se recomienda 1440 × 600 o mayor. |
| `urlDestino` | `url_destino` | Ruta del sitio (`/dulceria`, `/promociones`, `/peliculas/…`) o URL externa completa. |
| `fechaInicio` | `fecha_inicio` | `YYYY-MM-DD`. |
| `fechaFin` | `fecha_fin` | `YYYY-MM-DD` o `null`. |

Lista vacía (`[]`) cuando no hay banners vigentes; no 404. Un `complejoId` que no es número responde 400, como los demás endpoints.

## Qué hará el frontend cuando exista

- Agregar `listBanners(complexIds)` al puerto de contenido y mezclar los banners con las películas destacadas del carrusel del inicio.
- Si la imagen no carga, el banner se omite.
- Mientras el endpoint no exista, el carrusel sigue mostrando solo películas (no hay banners de relleno).

## Por confirmar

- Que la tabla `banner_promo` tenga datos de prueba con imágenes reales.
- Quién da de alta los banners (¿el sistema de gestión?).
- Si `imagen_url` apuntará al CDN de Cinépolis o a un almacenamiento propio. Si es otro dominio, hay que agregarlo a `img-src` en `frontend/deploy/nginx/security-headers.conf`.
