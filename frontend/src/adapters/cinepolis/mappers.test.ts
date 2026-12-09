import { describe, expect, it } from 'vitest'
import { conflictCode } from './client'
import * as M from './mappers'
import type * as D from './dto'

const formatos: D.FormatoDto[] = [{
  tipoSala: 'MACRO XE', nombreFormato: '3D',
  horarios: [{
    fecha: '2030-03-10', horaInicio: '23:10:00',
    funciones: [{ funcionId: 7, complejoId: 11, nombreComercial: 'Plaza', salaId: 3, nombreSala: 'Sala 3', idioma: 'Español', horaTermino: '01:20:00', esPreventa: false }]
  }]
}]

const mapa: D.MapaSala = {
  funcionId: 7,
  sala: { salaId: 3, complejoId: 11, nombreSala: 'Sala 3', tipoSala: 'Tradicional', capacidadAsientos: 3 },
  asientos: [
    { asientoId: 1, fila: 'A', columna: 1, numero: null, tipoAsiento: 'Tradicional', esAccesible: false, estado: 'disponible', areaCategoryCode: '01' },
    { asientoId: 2, fila: 'A', columna: 3, numero: '3', tipoAsiento: 'Silla de ruedas', esAccesible: true, estado: 'reservado', areaCategoryCode: '01' },
    { asientoId: 3, fila: 'B', columna: 2, numero: null, tipoAsiento: 'VIP', esAccesible: false, estado: 'vendido', areaCategoryCode: '02' }
  ],
  tarifas: [
    { tipoBoletoId: 10, nombre: 'Niños', areaCategoryCode: '01', precio: 60, cargo: 5 },
    { tipoBoletoId: 11, nombre: 'Admisión General', areaCategoryCode: '01', precio: 85.5, cargo: 5 },
    { tipoBoletoId: 11, nombre: 'Admisión General', areaCategoryCode: '02', precio: 120, cargo: 8 }
  ]
}

describe('adaptador de la API del equipo', () => {
  it('conserva los requisitos de Club confirmados sin suponer que la promoción admite invitados', () => {
    const dto: D.PromocionDto = { promocionId: 15, nombrePromocion: 'Promoción', tipoPromocion: '2x1',
      descripcion: null, restricciones: null, fechaInicioVigencia: '2026-12-01', fechaFinVigencia: null,
      nivelClub: null, aplicaTodos: true }
    expect(M.toPromotion(dto).requiresClubAccount).toBeNull()
    expect(M.toPromotion({ ...dto, requiereCuentaClub: true }).requiresClubAccount).toBe(true)
    expect(M.toPromotion({ ...dto, nivelClub: 'Fan' })).toMatchObject({ clubLevel: 'Fan', requiresClubAccount: true })
    expect(M.toPromotion({ ...dto, requiereCuentaClub: false }).requiresClubAccount).toBe(false)
  })

  it('convierte horarios locales y cruza la medianoche', () => {
    const [screening] = M.toScreenings(5, formatos)
    expect(screening).toMatchObject({ id: '7', movieId: '5', complexId: '11', businessDate: '2030-03-10', projection: { name: '3D' }, language: { code: 'es' } })
    expect(screening!.room.type).toEqual({ code: 'macro-xe', name: 'Macro XE' })
    expect(screening!.startsAt.toISOString()).toBe('2030-03-11T05:10:00.000Z')
    expect(screening!.endsAt.toISOString()).toBe('2030-03-11T07:20:00.000Z')
  })

  it('deduce los tipos de sala de cada cine con las experiencias primero', () => {
    const cartelera = [{ peliculaId: 1, formatos: [
      ...formatos,
      { tipoSala: 'Tradicional', nombreFormato: '2D', horarios: formatos[0]!.horarios },
      { tipoSala: 'IMAX', nombreFormato: '2D', horarios: [{ ...formatos[0]!.horarios[0]!, funciones: [{ ...formatos[0]!.horarios[0]!.funciones[0]!, complejoId: 12 }] }] }
    ] }] as unknown as D.CarteleraDto[]
    const result = M.complexFormatsOf(cartelera)
    expect(result['11']!.map(format => format.name)).toEqual(['Macro XE', '3D', 'Tradicional'])
    expect(result['12']!.map(format => format.code)).toEqual(['imax'])
  })

  it('arma el plano con la columna 1 a la derecha y pasillos vacíos', () => {
    const layout = M.toSeatLayout(mapa)
    expect(layout.rows.map(row => row.label)).toEqual(['A', 'B'])
    expect(layout.rows[0]!.cells.map(cell => cell?.id ?? null)).toEqual(['2', null, '1'])
    expect(layout.rows[0]!.cells[0]).toMatchObject({ label: 'A3', kind: 'accessible' })
    expect(layout.rows[1]!.cells[1]).toMatchObject({ label: 'B2', kind: 'premium' })
    expect(mapa.asientos.map(seat => M.toSeatStatus(seat.estado))).toEqual(['available', 'held', 'sold'])
  })

  it('usa la tarifa general del área de cada asiento', () => {
    const prices = M.toTicketPrices(mapa)
    expect(prices.map(price => [price.ticketTypeId, price.priceCents])).toEqual([['10', 6000], [M.GENERAL_TICKET, 8550]])
    expect(M.fareFor(mapa, 3, M.GENERAL_TICKET)?.precio).toBe(120)
    // Niños no tiene precio en el área 02: se cobra la general de esa área.
    expect(M.fareFor(mapa, 3, '10')?.precio).toBe(120)
    expect(M.fareFor(mapa, 1, '10')?.precio).toBe(60)
  })

  it('cotiza la dulcería como el backend', () => {
    const product: D.ProductoDto = {
      productoId: 1, categoriaId: 1, nombreProducto: 'Combo', estructura: 'combo', descripcion: null, imagenUrl: null, catalogoId: 4, precio: 100,
      reglas: [
        { reglaId: 1, titulo: 'Tamaño', grupoTitulo: null, tipoModificador: 'size', bloquePalomitas: 1, min: 1, max: 1,
          opciones: [{ opcionId: 1, nombre: 'Grande', extra: 0, precioVariante: 130 }] },
        { reglaId: 2, titulo: 'Sabor', grupoTitulo: null, tipoModificador: 'flavor', bloquePalomitas: 1, saboresPalomitas: true, min: 1, max: 2,
          opciones: [{ opcionId: 2, nombre: 'Caramelo', extra: 15, precioVariante: null }, { opcionId: 3, nombre: 'Queso', extra: 10, precioVariante: null }] },
        { reglaId: 3, titulo: 'Extra', grupoTitulo: null, tipoModificador: 'extra', bloquePalomitas: null, min: 0, max: 2,
          opciones: [{ opcionId: 4, nombre: 'Salsa', extra: 7.5, precioVariante: null }, { opcionId: 5, nombre: 'Chile', extra: 5, precioVariante: null }] }
      ]
    }
    expect(M.unitPriceCents(product, [])).toBe(10000)
    // Variante 130 + sabor más caro 15 + extras 7.50 + 5.
    expect(M.unitPriceCents(product, [1, 2, 3, 4, 5])).toBe(15750)
  })

  it('limita los sabores según el tamaño elegido', () => {
    const category: D.CategoriaDulceriaDto = { categoriaId: 2, nombreCategoria: 'Clásicos', productos: [], combos: [] }
    const product = M.toProduct({
      productoId: 9, categoriaId: 2, nombreProducto: 'Palomitas', estructura: 'compound', descripcion: null, imagenUrl: null, catalogoId: 4, precio: 109,
      reglas: [
        { reglaId: 1, titulo: 'Tamaño', grupoTitulo: 'Palomitas', tipoModificador: 'size', bloquePalomitas: 1, min: 1, max: 1,
          opciones: [{ opcionId: 10, nombre: 'Jumbo', extra: 0, precioVariante: 133 }, { opcionId: 11, nombre: 'Para llevar', extra: 37, precioVariante: null }] },
        { reglaId: 2, titulo: 'Sabor', grupoTitulo: 'Palomitas', tipoModificador: 'flavor', bloquePalomitas: 1, saboresPalomitas: true, min: 1, max: 4,
          maximosPorTamano: { 10: 2, 11: 4 }, opciones: [] }
      ]
    }, category)
    expect(product.rules[0]!.options[0]!.extraCents).toBe(2400)
    expect(product.rules[0]?.title).toBe('Palomitas: SELECCIONA EL TAMAÑO')
    expect(product.rules[1]).toMatchObject({ title: 'Palomitas: SELECCIONA EL SABOR', max: 4, maxByOption: { '10': 2, '11': 4 }, chargeHighest: true })
  })

  it('convierte el comprobante en compra confirmada', () => {
    const purchase = M.toPurchase({
      folio: 'WEB-1', qrPayload: 'qr', validacionQr: 'qr',
      ticket: {
        orden: { folio: 'WEB-1', estado: 'pagada', fechaVenta: '2030-03-10T12:00:00', formaPago: 'Tarjeta', cargoServicio: 5, importeTotal: 120.5 },
        subtotalBoletos: 85.5, subtotalDulceria: 30, puntosAcreditados: 0,
        boletos: [{ nombreComercial: 'Plaza', titulo: 'Película', horario: '2030-03-10 18:30', nombreSala: 'Sala 3', funcionId: 7, asientoId: 1, fila: 'A', columna: 1, numero: null, tipoBoleto: 'Admisión General', precioUnitario: 85.5 }],
        productos: [{ productoId: 1, nombreProducto: 'Refresco', cantidad: 2, precioUnitario: 15, opciones: ['Grande'] }]
      }
    })
    expect(purchase).toMatchObject({
      id: 'WEB-1', status: 'confirmed', ticketCode: 'WEB-1', admissionToken: 'qr', complex: { name: 'Plaza' },
      tickets: [{ seatLabel: 'A1', priceCents: 8550 }], items: [{ detail: 'Grande', totalCents: 3000 }],
      totals: { subtotalCents: 11550, serviceFeeCents: 500, totalCents: 12050 }, cancellation: { allowed: false }
    })
    expect(purchase.screening?.startsAt.toISOString()).toBe('2030-03-11T00:30:00.000Z')
  })

  it('lleva el id de la película en el slug y traduce los conflictos', () => {
    expect(M.movieSlug(1023, 'Atrápelo Quien Pueda')).toBe('1023-atrapelo-quien-pueda')
    expect(M.movieIdFromSlug('1023-atrapelo-quien-pueda')).toBe(1023)
    expect(conflictCode('El precio cambió. Revisa las tarifas y la dulcería antes de confirmar.')).toBe('QUOTE_CHANGED')
    expect(conflictCode('Uno o más asientos carecen de una reserva vigente de esta sesión.')).toBe('HOLD_EXPIRED')
    expect(conflictCode('El saldo vigente de Club no cubre el total de la compra.')).toBe('INSUFFICIENT_POINTS')
    expect(conflictCode('Inicia sesión con la cuenta titular de la tarjeta Club.')).toBe('CONFLICT')
  })
})

describe('Club', () => {
  const profile: D.PerfilClub = {
    socioId: 4, usuarioCc: 'ana.club', numeroTarjeta: '1000000000000004', nombre: 'Ana', apellidos: 'López', correo: 'ana@example.com',
    genero: 'Mujer', codigoPostal: '91000', telefono: null,
    puntosAcumulados: 37, puntosVencenFecha: '2027-12-31', nivelId: 1, nombreNivel: 'Fan', porcentajeAcumulacionPuntos: 5,
    visitasSemestreActual: 3, siguienteNivel: 'Fanático', metaVisitas: 12
  }
  const ticket = (folio: string, fechaVenta: string, formaPago: string, importeTotal: number, puntosAcreditados: number): D.TicketDigital => ({
    folio, qrPayload: 'qr', validacionQr: 'qr',
    ticket: {
      orden: { folio, estado: 'pagada', fechaVenta, formaPago, cargoServicio: 0, importeTotal },
      subtotalBoletos: 0, subtotalDulceria: importeTotal, puntosAcreditados, boletos: [],
      productos: [{ productoId: 1, nombreProducto: 'Refresco', cantidad: 1, precioUnitario: importeTotal, opciones: [] }]
    }
  })

  it('marca las compras pagadas con puntos y los puntos abonados', () => {
    expect(M.toPurchase(ticket('WEB-1', '2030-03-10T12:00:00', 'Puntos', 45, 0))).toMatchObject({ paidWithPoints: true, pointsEarnedCents: 0 })
    expect(M.toPurchase(ticket('WEB-2', '2030-03-10T12:00:00', 'Tarjeta', 90, 4.5))).toMatchObject({ paidWithPoints: false, pointsEarnedCents: 450 })
  })

  it('arma la membresía con el perfil y los movimientos con las compras del socio', () => {
    const purchases = [
      M.toPurchase(ticket('WEB-1', '2030-03-09T12:00:00', 'Tarjeta', 90, 4.5)),
      M.toPurchase(ticket('WEB-2', '2030-03-10T12:00:00', 'Puntos', 45, 0)),
      M.toPurchase(ticket('WEB-3', '2030-03-08T12:00:00', 'Tarjeta', 10, 0))
    ]
    expect(M.toClubMembership(profile, purchases)).toMatchObject({
      memberNumber: '1000000000000004', firstName: 'Ana', levelName: 'Fan', pointsPercent: 5, visits: 3,
      gender: 'Mujer', postalCode: '91000', phone: null,
      nextLevel: { name: 'Fanático', minVisits: 12 }, pointsBalanceCents: 3700, pointsExpireOn: '2027-12-31',
      movements: [{ purchaseId: 'WEB-2', description: 'Dulcería', pointsCents: -4500 }, { purchaseId: 'WEB-1', pointsCents: 450 }]
    })
    expect(M.toClubMembership(profile, [M.toPurchase(ticket('WEB-4', '2030-03-11T12:00:00', 'Tarjeta', 90, 4.5), 'Xalapa Centro')]).movements[0]?.description)
      .toBe('Dulcería · Xalapa Centro')
    expect(M.toClubMembership({ ...profile, siguienteNivel: null, metaVisitas: null }, []).nextLevel).toBeNull()
  })
})

describe('imagen de producto', () => {
  it('acepta solo URLs absolutas https', () => {
    expect(M.imageUrl(' https://foods-static-content.cinepolis.com/a.png ')).toBe('https://foods-static-content.cinepolis.com/a.png')
    expect(M.imageUrl('http://ejemplo.com/a.png')).toBeNull()
    expect(M.imageUrl('/img/a.png')).toBeNull()
    expect(M.imageUrl('')).toBeNull()
    expect(M.imageUrl(null)).toBeNull()
  })
})
