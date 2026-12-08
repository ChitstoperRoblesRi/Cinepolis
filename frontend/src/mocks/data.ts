/**
 * Datos ficticios del simulador, con la forma exacta de los DTO de la API del equipo (`adapters/cinepolis/dto.ts`).
 * La programación se genera para los próximos 14 días a partir de hoy, en la zona horaria de los complejos.
 */
import { addDays, dateInZone } from '@/shared/lib/datetime'
import type * as D from '@/adapters/cinepolis/dto'

export const CIUDADES: D.CiudadDto[] = [
  { ciudadId: 1, nombreCiudad: 'Xalapa' },
  { ciudadId: 2, nombreCiudad: 'Veracruz' }
]

const complejo = (complejoId: number, ciudadId: number, nombreComercial: string, tipoComplejo: string, slug: string): D.ComplejoDto =>
  ({ complejoId, ciudadId, nombreComercial, tipoComplejo, direccion: 'Dirección por confirmar', codigoPostal: '91000', slug, imagenUrl: null })

export const COMPLEJOS: D.ComplejoDto[] = [
  complejo(1, 1, 'Xalapa Centro', 'Tradicional', 'xalapa-centro'),
  complejo(2, 1, 'Xalapa Centro VIP', 'VIP', 'xalapa-centro-vip'),
  complejo(3, 2, 'Veracruz Andamar', 'Tradicional', 'veracruz-andamar')
]

export interface Sala { salaId: number; complejoId: number; nombreSala: string; tipoSala: string; formato: '2D' | '3D'; filas: number }

export const SALAS: Sala[] = [
  { salaId: 11, complejoId: 1, nombreSala: 'Sala 1', tipoSala: 'IMAX', formato: '3D', filas: 10 },
  { salaId: 12, complejoId: 1, nombreSala: 'Sala 2', tipoSala: 'MACRO XE', formato: '2D', filas: 9 },
  { salaId: 13, complejoId: 1, nombreSala: 'Sala 3', tipoSala: 'Tradicional', formato: '2D', filas: 8 },
  { salaId: 21, complejoId: 2, nombreSala: 'Sala VIP 1', tipoSala: 'VIP', formato: '2D', filas: 5 },
  { salaId: 31, complejoId: 3, nombreSala: 'Sala 1', tipoSala: 'Tradicional', formato: '3D', filas: 8 },
  { salaId: 32, complejoId: 3, nombreSala: 'Sala 2', tipoSala: 'Tradicional', formato: '2D', filas: 8 }
]

export interface Pelicula extends Omit<D.DetallePeliculaDto, 'formatos'> { categoria: string; desdeDia: number }

const pelicula = (peliculaId: number, titulo: string, clasificacion: string, genero: string, duracionMin: number, sinopsis: string,
  categoria = 'En Cartelera', desdeDia = 0): Pelicula =>
  ({ peliculaId, titulo, clasificacion, genero, duracionMin, sinopsis, categoria, desdeDia, trailerUrl: null, posterUrl: null, directores: ['Dirección por confirmar'], reparto: [] })

export const PELICULAS: Pelicula[] = [
  // Con un tráiler de YouTube (como algunos de la base) para probar su reproductor en la ficha y en el carrusel.
  { ...pelicula(101, 'Horizonte infinito', 'B', 'Ciencia ficción', 138, 'Una tripulación cruza los límites del sistema solar para encontrar un nuevo hogar para la humanidad.', 'Estreno'),
    trailerUrl: 'https://www.youtube.com/watch?v=xhFW9lTO5EU' },
  pelicula(102, 'Ciudad de sombras', 'B15', 'Suspenso', 114, 'Una detective sigue una pista imposible a través de una ciudad que nunca duerme.'),
  pelicula(103, 'El último verano', 'A', 'Drama', 107, 'Cuatro amigos vuelven al lugar donde crecieron para cumplir una promesa pendiente.'),
  pelicula(104, 'La gran travesía', 'AA', 'Animación', 98, 'Un grupo de animales del bosque emprende un viaje para salvar el río que les da hogar.'),
  pelicula(105, 'Ecos del abismo', 'C', 'Terror', 101, 'Una expedición submarina descubre que algo responde a sus señales desde el fondo del océano.'),
  pelicula(106, 'Guardianes del arrecife', 'AA', 'Animación', 92, 'Una tortuga marina y un pez payaso unen fuerzas para proteger su arrecife de una tormenta.', 'Preventa', 4)
]

/* Programación */

export interface Funcion { funcionId: number; sala: Sala; pelicula: Pelicula; fecha: string; horaInicio: string; horaTermino: string; idioma: string }

const HORARIOS = ['13:20', '16:10', '19:00', '21:45']
const DIAS = 14

function sumar(hora: string, minutos: number): string {
  const total = (Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5)) + minutos) % (24 * 60)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}:00`
}

let programa: { hoy: string; funciones: Map<number, Funcion> } | null = null

/** Funciones de hoy a 13 días. El id codifica día, sala y horario para que sea estable al recargar el mismo día. */
export function funciones(): Map<number, Funcion> {
  const hoy = dateInZone(new Date())
  if (programa?.hoy === hoy) return programa.funciones
  const lista = new Map<number, Funcion>()
  for (let dia = 0; dia < DIAS; dia++) {
    const fecha = addDays(hoy, dia)
    SALAS.forEach((sala, i) => HORARIOS.forEach((horaInicio, h) => {
      const disponibles = PELICULAS.filter(item => item.desdeDia <= dia)
      const peli = disponibles[(i + h + dia) % disponibles.length]!
      const funcionId = Number(`${dia + 10}${sala.salaId}${h}`)
      lista.set(funcionId, {
        funcionId, sala, pelicula: peli, fecha, horaInicio: `${horaInicio}:00`,
        horaTermino: sumar(horaInicio, peli.duracionMin + 15), idioma: h === 3 ? 'Subtitulada' : 'Español'
      })
    }))
  }
  programa = { hoy, funciones: lista }
  return lista
}

/** Agrupa funciones como `CarteleraDto.formatos`: tipo de sala y formato, luego fecha y hora. */
export function formatos(lista: Funcion[]): D.FormatoDto[] {
  const grupos = new Map<string, D.FormatoDto>()
  for (const f of lista) {
    const clave = `${f.sala.tipoSala}|${f.sala.formato}`
    const formato = grupos.get(clave) ?? { tipoSala: f.sala.tipoSala, nombreFormato: f.sala.formato, horarios: [] }
    grupos.set(clave, formato)
    let horario = formato.horarios.find(item => item.fecha === f.fecha && item.horaInicio === f.horaInicio)
    if (!horario) formato.horarios.push(horario = { fecha: f.fecha, horaInicio: f.horaInicio, funciones: [] })
    const nombreComercial = COMPLEJOS.find(item => item.complejoId === f.sala.complejoId)!.nombreComercial
    horario.funciones.push({
      funcionId: f.funcionId, complejoId: f.sala.complejoId, nombreComercial, salaId: f.sala.salaId, nombreSala: f.sala.nombreSala,
      idioma: f.idioma, horaTermino: f.horaTermino, esPreventa: f.pelicula.categoria === 'Preventa'
    })
  }
  return [...grupos.values()]
}

/* Sala y tarifas */

const COLUMNAS = [1, 2, 3, 5, 6, 7, 8, 9, 10, 12, 13, 14] // 4 y 11 son pasillos.

export function asientos(f: Funcion): Omit<D.AsientoLectura, 'estado'>[] {
  const vip = f.sala.tipoSala === 'VIP'
  return Array.from({ length: f.sala.filas }, (_, r) => String.fromCharCode(65 + r)).flatMap((fila, r) =>
    (vip ? COLUMNAS.slice(0, 8) : COLUMNAS).map(columna => {
      const accesible = r === 0 && columna <= 2
      return {
        asientoId: f.funcionId * 1000 + r * 20 + columna, fila, columna, numero: null, esAccesible: accesible,
        tipoAsiento: accesible ? 'Silla de ruedas' : vip ? 'VIP' : r >= f.sala.filas - 2 ? 'Especial' : 'Tradicional',
        areaCategoryCode: !vip && r >= f.sala.filas - 2 ? '02' : '01'
      }
    }))
}

const PRECIO_SALA: Record<string, number> = { 'Tradicional': 85, 'MACRO XE': 115, 'IMAX': 130, 'VIP': 160 }

export function tarifas(f: Funcion): D.TarifaFuncion[] {
  const base = PRECIO_SALA[f.sala.tipoSala]! + (f.sala.formato === '3D' ? 20 : 0)
  const areas = f.sala.tipoSala === 'VIP' ? [['01', 0]] as const : [['01', 0], ['02', 25]] as const
  return areas.flatMap(([areaCategoryCode, extra]) => [
    { tipoBoletoId: 1, nombre: 'Admisión General', areaCategoryCode, precio: base + extra, cargo: 6 },
    { tipoBoletoId: 2, nombre: 'Niños', areaCategoryCode, precio: base + extra - 20, cargo: 6 },
    { tipoBoletoId: 3, nombre: 'Adulto mayor', areaCategoryCode, precio: base + extra - 25, cargo: 6 }
  ])
}

/** Ocupación inicial fija por asiento, para que la sala no se vea vacía. */
export function vendidoDeOrigen(asientoId: number): boolean {
  return ((asientoId * 2654435761) >>> 0) % 100 < 22
}

/* Dulcería */

const opcion = (opcionId: number, nombre: string, extra = 0, precioVariante: number | null = null): D.Opcion => ({ opcionId, nombre, extra, precioVariante })

const regla = (reglaId: number, titulo: string, tipoModificador: string, min: number, max: number, opciones: D.Opcion[],
  extra: Partial<D.Regla> = {}): D.Regla => ({ reglaId, titulo, grupoTitulo: null, tipoModificador, bloquePalomitas: null, min, max, opciones, ...extra })

const producto = (productoId: number, categoriaId: number, nombreProducto: string, estructura: string, precio: number, descripcion: string,
  reglas: D.Regla[] = []): D.ProductoDto =>
  ({ productoId, categoriaId, nombreProducto, estructura, precio, descripcion, imagenUrl: null, catalogoId: 1, reglas })

const SABORES = [opcion(1101, 'Mantequilla'), opcion(1102, 'Caramelo', 29), opcion(1103, 'Queso', 29), opcion(1104, 'Chile y limón', 29)]
const REFRESCOS = [opcion(1201, 'Coca-Cola®'), opcion(1202, 'Sprite®'), opcion(1203, 'Fanta® Naranja')]

export const DULCERIA: D.CategoriaDulceriaDto[] = [
  {
    categoriaId: 1, nombreCategoria: 'Palomitas', combos: [], productos: [
      producto(1, 1, 'Palomitas', 'compound', 109, 'Palomitas recién hechas en canasta.', [
        regla(1, 'Tamaño', 'size', 1, 1, [opcion(1001, 'Jumbo', 0, 133), opcion(1002, 'Grande', 0, 119), opcion(1003, 'Para llevar', 37)],
          { grupoTitulo: 'Palomitas', bloquePalomitas: 1 }),
        regla(2, 'Sabor', 'flavor', 1, 4, SABORES,
          { grupoTitulo: 'Palomitas', bloquePalomitas: 1, saboresPalomitas: true, maximosPorTamano: { 1001: 2, 1002: 2, 1003: 4 } })
      ])
    ]
  },
  {
    categoriaId: 2, nombreCategoria: 'Bebidas', combos: [], productos: [
      producto(2, 2, 'Refresco', 'compound', 62, 'Refresco de máquina con hielo.', [
        regla(3, 'Tamaño', 'size', 1, 1, [opcion(1301, 'Mediano'), opcion(1302, 'Grande', 0, 72), opcion(1303, 'Jumbo', 0, 79)]),
        regla(4, 'Sabor', 'flavor', 1, 1, REFRESCOS)
      ]),
      producto(3, 2, 'Agua natural 1 L', 'simple', 38, 'Botella de agua natural.')
    ]
  },
  {
    categoriaId: 3, nombreCategoria: 'Snacks', combos: [], productos: [
      producto(4, 3, 'Nachos', 'compound', 89, 'Totopos con queso amarillo.', [
        regla(5, 'Extras', 'extra', 0, 2, [opcion(1401, 'Jalapeños'), opcion(1402, 'Queso extra', 15)])
      ]),
      producto(5, 3, 'Hot dog', 'simple', 79, 'Salchicha de pavo en pan suave.'),
      producto(6, 3, 'Chocolate', 'simple', 35, 'Barra de chocolate con cacahuate.')
    ]
  },
  {
    categoriaId: 4, nombreCategoria: 'Combos', productos: [], combos: [
      producto(7, 4, 'Combo pareja', 'combo', 289, 'Palomitas grandes, dos refrescos grandes y un chocolate.', [
        regla(6, 'Sabor', 'flavor', 1, 2, SABORES.map(item => ({ ...item, opcionId: item.opcionId + 1000 })),
          { grupoTitulo: 'Palomitas', bloquePalomitas: 1, saboresPalomitas: true }),
        regla(7, 'Sabor', 'flavor', 1, 1, REFRESCOS.map(item => ({ ...item, opcionId: item.opcionId + 1000 })), { grupoTitulo: 'Refresco 1' }),
        regla(8, 'Sabor', 'flavor', 1, 1, REFRESCOS.map(item => ({ ...item, opcionId: item.opcionId + 2000 })), { grupoTitulo: 'Refresco 2' })
      ])
    ]
  }
]
