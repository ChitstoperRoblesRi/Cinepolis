/**
 * El mismo motor de promociones que `MotorPromociones` del backend, para el simulador: qué promociones se ofrecen en una
 * compra, cuáles quedan bloqueadas (con el motivo) y el descuento de las elegidas. Importes en centavos.
 */
import type * as D from '@/adapters/cinepolis/dto'

export interface Regla {
  promocionId: number
  nombre: string
  tipo: string
  descripcion: string
  restricciones: string
  nivelNombre: string | null
  nivelVisitasMin: number | null
  aplicaA: 'boletos' | 'dulceria' | 'ambos'
  beneficio: '2x1' | 'porcentaje' | 'precio_fijo' | 'monto_fijo' | 'producto_gratis' | null
  /** Porcentaje, o pesos en centavos. */
  valor: number | null
  productoRegaloId: number | null
  productoRegaloNombre: string | null
  dias: number[] | null
  tiposSala: string[] | null
  /** Nombres de formato de proyección (2D, 3D…); vacío: todos. */
  formatos: string[]
  horaMin: string | null
  horaMax: string | null
  boletosMin: number | null
  boletosMax: number | null
  cupo: number | null
  periodoCupo: 'dia' | 'semana' | 'mes' | 'semestre' | 'vigencia' | null
  acumulable: boolean
  requiereFolio: boolean
  mastercard: boolean
}

export interface Contexto {
  fecha: string
  hora: string
  tipoSala: string | null
  formato: string | null
  socioId: number | null
  socioVisitasMin: number | null
}

export interface FolioMock { folioId: number; codigo: string; promocionId: number; tipoFolio: string; tipoUso: string; usosRestantes: number | null }
export interface UnidadBoleto { asientoId: number; precio: number }
export interface UnidadProducto { productoId: number; precio: number }

interface Aplicada { cantidad: number; descuento: number; asientos: number[]; folioId: number | null }

export interface Resultado {
  promociones: D.PromocionEvaluada[]
  descuento: number
  descuentoDulceria: number
  descuentoAsientos: Map<number, number>
  incompatibles: boolean
}

const completa = (r: Regla) => r.aplicaA === 'ambos' && (r.beneficio === 'porcentaje' || r.beneficio === 'monto_fijo')
const enDulceria = (r: Regla) => r.beneficio === 'producto_gratis' || (r.aplicaA === 'dulceria' && !completa(r))
const porUso = (r: Regla) => completa(r) ? 0 : r.beneficio === '2x1' ? 2 : 1
const unitario = (r: Regla, precio: number) => r.beneficio === 'porcentaje' ? Math.round(precio * (r.valor ?? 0) / 100)
  : r.beneficio === 'precio_fijo' ? Math.max(0, precio - (r.valor ?? 0))
    : r.beneficio === 'monto_fijo' ? Math.min(precio, r.valor ?? 0) : 0
const PERIODOS: Record<string, string> = { dia: 'hoy', semana: 'esta semana', mes: 'este mes', semestre: 'este semestre' }

function visible(r: Regla, c: Contexto, conBoletos: boolean): boolean {
  if (!r.beneficio) return false
  if (r.nivelVisitasMin !== null && c.socioId === null) return false
  if (!conBoletos && r.aplicaA === 'boletos' && r.beneficio !== 'producto_gratis') return false
  if (r.dias?.length && !r.dias.includes(new Date(`${c.fecha}T12:00:00Z`).getUTCDay())) return false
  if (r.horaMin && c.hora < r.horaMin) return false
  if (r.horaMax && c.hora > r.horaMax) return false
  if (conBoletos && r.tiposSala?.length && !r.tiposSala.some(tipo => tipo.toLowerCase() === c.tipoSala?.toLowerCase())) return false
  if (conBoletos && r.formatos.length && !r.formatos.includes(c.formato ?? '')) return false
  return true
}

function conflicto(r: Regla, aplicadas: Iterable<number>, visibles: Regla[]): string | null {
  for (const id of aplicadas) {
    if (id === r.promocionId) continue
    const otra = visibles.find(item => item.promocionId === id)!
    if (!r.acumulable || !otra.acumulable) return `No se combina con «${otra.nombre}».`
  }
  return null
}

function usoCompatible(tipoUso: string, r: Regla) {
  return tipoUso === 'ambos' || r.aplicaA === 'ambos' || (tipoUso === 'boletos' && !enDulceria(r)) || (tipoUso === 'alimentos' && enDulceria(r))
}

function capacidad(r: Regla, c: Contexto, totalBoletos: number, asientos: UnidadBoleto[], piezas: UnidadProducto[], usados: Map<number, number>,
  folios: FolioMock[], tarjeta: boolean, yaAplicados = 0): { maximo: number; motivo: string | null; folio: FolioMock | null } {
  if (r.nivelVisitasMin !== null && (c.socioVisitasMin ?? -1) < r.nivelVisitasMin)
    return { maximo: 0, motivo: `Exclusiva para socios Club desde el nivel ${r.nivelNombre}.`, folio: null }
  let folio: FolioMock | null = null
  if (r.mastercard) {
    if (!tarjeta) return { maximo: 0, motivo: 'Valida tu tarjeta Mastercard en «Agregar folios y promociones» para usarla.', folio: null }
    folio = folios.find(f => f.promocionId === r.promocionId && f.tipoFolio === 'Mastercard2x1') ?? null
    if (!folio) return { maximo: 0, motivo: 'La promoción Mastercard ya no tiene usos disponibles.', folio: null }
  } else if (r.requiereFolio) {
    folio = folios.find(f => f.promocionId === r.promocionId && f.tipoFolio !== 'Mastercard2x1' && usoCompatible(f.tipoUso, r)) ?? null
    if (!folio) return { maximo: 0, motivo: 'Ingresa tu folio en «Agregar folios y promociones» para usarla.', folio: null }
  }
  let cupo: number | null = null
  if (r.cupo !== null) {
    if (c.socioId === null && !r.mastercard) return { maximo: 0, motivo: 'Inicia sesión con tu cuenta Club para usarla.', folio }
    cupo = Math.max(0, r.cupo - (usados.get(r.promocionId) ?? 0) - yaAplicados)
    if (cupo === 0 && yaAplicados === 0) return { maximo: 0, motivo: `Ya usaste esta promoción ${PERIODOS[r.periodoCupo ?? ''] ?? 'las veces permitidas'}.`, folio }
  }
  const uso = porUso(r)
  if (r.boletosMin !== null && totalBoletos < r.boletosMin)
    return { maximo: 0, motivo: `Para poder usar esta promoción debes seleccionar por lo menos ${r.boletosMin} asientos.`, folio }
  let porUnidades: number
  let sinUnidades: string
  if (uso === 0) {
    porUnidades = yaAplicados > 0 ? 0 : asientos.length + piezas.length > 0 ? 1 : 0
    sinUnidades = 'Agrega boletos o alimentos para usarla.'
  } else if (enDulceria(r)) {
    const candidatas = r.beneficio === 'producto_gratis' ? piezas.filter(p => p.productoId === r.productoRegaloId) : piezas
    if (r.beneficio === '2x1' && r.aplicaA === 'dulceria') {
      const cuenta = new Map<number, number>()
      for (const p of candidatas) cuenta.set(p.productoId, (cuenta.get(p.productoId) ?? 0) + 1)
      porUnidades = [...cuenta.values()].reduce((sum, n) => sum + Math.floor(n / 2), 0)
    } else porUnidades = candidatas.length
    sinUnidades = r.beneficio === 'producto_gratis' ? `Agrega ${r.productoRegaloNombre ?? 'el producto de la promoción'} a tu pedido para usarla.`
      : r.beneficio === '2x1' ? 'Agrega dos piezas del mismo producto para usarla.' : 'Agrega alimentos a tu compra para usarla.'
  } else {
    porUnidades = Math.floor(asientos.length / uso)
    if (r.boletosMax !== null) porUnidades = Math.min(porUnidades, Math.max(0, Math.floor(r.boletosMax / uso) - yaAplicados))
    sinUnidades = totalBoletos === 0 ? 'Esta promoción es para boletos.'
      : `Para poder usar esta promoción debes seleccionar por lo menos ${uso * (yaAplicados + 1)} asientos.`
  }
  let maximo = porUnidades
  if (cupo !== null) maximo = Math.min(maximo, cupo)
  if (folio?.usosRestantes != null) maximo = Math.min(maximo, Math.max(0, folio.usosRestantes - yaAplicados))
  if (maximo > 0 || yaAplicados > 0) return { maximo: Math.max(0, maximo), motivo: null, folio }
  if (folio?.usosRestantes === 0) return { maximo: 0, motivo: 'Tu folio ya no tiene usos disponibles.', folio }
  return { maximo: 0, motivo: sinUnidades, folio }
}

function aplicar(r: Regla, asientos: UnidadBoleto[], piezas: UnidadProducto[], tomados: number[], porAsiento: Map<number, number>,
  dulceria: { total: number }): number {
  const sumar = (id: number, d: number) => { porAsiento.set(id, (porAsiento.get(id) ?? 0) + d); return d }
  if (completa(r)) {
    let restante = r.beneficio === 'monto_fijo' ? r.valor ?? 0 : Infinity
    let total = 0
    for (const a of asientos.splice(0)) {
      const d = r.beneficio === 'porcentaje' ? Math.round(a.precio * (r.valor ?? 0) / 100) : Math.min(a.precio, restante)
      restante -= d
      total += sumar(a.asientoId, d)
      tomados.push(a.asientoId)
    }
    for (const p of piezas.splice(0)) {
      const d = r.beneficio === 'porcentaje' ? Math.round(p.precio * (r.valor ?? 0) / 100) : Math.min(p.precio, restante)
      restante -= d
      dulceria.total += d
      total += d
    }
    return total
  }
  if (enDulceria(r)) {
    if (r.beneficio === 'producto_gratis') {
      const regalo = piezas.splice(piezas.findIndex(p => p.productoId === r.productoRegaloId), 1)[0]!
      dulceria.total += regalo.precio
      return regalo.precio
    }
    if (r.beneficio === '2x1') {
      const id = piezas.find(p => piezas.filter(q => q.productoId === p.productoId).length >= 2)!.productoId
      const par = [0, 1].map(() => piezas.splice(piezas.findIndex(p => p.productoId === id), 1)[0]!)
      const gratis = Math.min(...par.map(p => p.precio))
      dulceria.total += gratis
      return gratis
    }
    const pieza = piezas.shift()!
    const d = unitario(r, pieza.precio)
    dulceria.total += d
    return d
  }
  if (r.beneficio === '2x1') {
    const par = asientos.splice(0, 2)
    par.forEach(a => tomados.push(a.asientoId))
    const gratis = par[0]!.precio < par[1]!.precio ? par[0]! : par[1]!
    return sumar(gratis.asientoId, gratis.precio)
  }
  const asiento = asientos.shift()!
  tomados.push(asiento.asientoId)
  return sumar(asiento.asientoId, unitario(r, asiento.precio))
}

export function evaluar(reglas: Regla[], c: Contexto, boletos: UnidadBoleto[], productos: UnidadProducto[], elegidas: D.PromocionElegida[],
  usados: Map<number, number>, folios: FolioMock[], tarjeta: boolean): Resultado {
  const visibles = reglas.filter(r => visible(r, c, boletos.length > 0))
  const asientos = [...boletos]
  const piezas = [...productos]
  const porAsiento = new Map<number, number>()
  const dulceria = { total: 0 }
  const aplicadas = new Map<number, Aplicada>()
  const bloqueos = new Map<number, string>()
  let incompatibles = false

  const vistas = new Set<number>()
  for (const elegida of elegidas) {
    if (elegida.cantidad <= 0 || vistas.has(elegida.promocionId)) continue
    vistas.add(elegida.promocionId)
    const r = visibles.find(item => item.promocionId === elegida.promocionId)
    if (!r) continue
    const choque = conflicto(r, aplicadas.keys(), visibles)
    if (choque) { bloqueos.set(r.promocionId, choque); incompatibles = true; continue }
    const { maximo, motivo, folio } = capacidad(r, c, boletos.length, asientos, piezas, usados, folios, tarjeta)
    if (maximo === 0) { bloqueos.set(r.promocionId, motivo ?? 'Esta promoción no aplica a tu compra.'); continue }
    const cantidad = Math.min(elegida.cantidad, maximo)
    const tomados: number[] = []
    let descuento = 0
    for (let i = 0; i < cantidad; i++) descuento += aplicar(r, asientos, piezas, tomados, porAsiento, dulceria)
    aplicadas.set(r.promocionId, { cantidad, descuento, asientos: tomados, folioId: folio?.folioId ?? null })
  }

  // Como `UsosPorCompra`: cupo restante, máximo de boletos, usos del folio y asientos de una compra (10).
  const disponibles = (r: Regla, folioId: number | null) => {
    const uso = porUso(r)
    if (uso === 0) return 1
    let limite: number | null = null
    const menor = (valor: number) => { limite = limite === null ? valor : Math.min(limite, valor) }
    if (r.cupo !== null && (c.socioId !== null || r.mastercard)) menor(Math.max(0, r.cupo - (usados.get(r.promocionId) ?? 0)))
    const usosFolio = folios.find(f => f.folioId === folioId)?.usosRestantes
    if (usosFolio != null) menor(usosFolio)
    if (!enDulceria(r)) {
      if (r.boletosMax !== null) menor(Math.floor(r.boletosMax / uso))
      menor(Math.floor(10 / uso))
    }
    return limite
  }
  const evaluada = (r: Regla, extra: Partial<D.PromocionEvaluada>): D.PromocionEvaluada => conUsos(r, {
    promocionId: r.promocionId, nombre: r.nombre, tipo: r.tipo, descripcion: r.descripcion, restricciones: r.restricciones, nivelClub: r.nivelNombre,
    aplicaA: r.aplicaA, beneficio: r.beneficio, valor: r.valor, requiereFolio: r.requiereFolio && !r.mastercard, requiereTarjeta: r.mastercard,
    porUso: porUso(r), cantidad: 0, maximo: 0, disponibles: null, estado: 'disponible', motivo: null, descuento: 0, asientos: [], folioId: null,
    ...extra
  })
  // Sin su folio o tarjeta todavía no se sabe cuántas veces se podrá usar.
  const conUsos = (r: Regla, item: D.PromocionEvaluada): D.PromocionEvaluada =>
    ({ ...item, disponibles: (r.requiereFolio || r.mastercard) && item.folioId === null ? null : disponibles(r, item.folioId) })
  const promociones = visibles.map(r => {
    const aplicada = aplicadas.get(r.promocionId)
    if (aplicada) {
      const { maximo } = capacidad(r, c, boletos.length, asientos, piezas, usados, folios, tarjeta, aplicada.cantidad)
      return evaluada(r, { cantidad: aplicada.cantidad, maximo: aplicada.cantidad + maximo, estado: 'aplicada', descuento: aplicada.descuento / 100,
        asientos: aplicada.asientos, folioId: aplicada.folioId })
    }
    const choque = bloqueos.get(r.promocionId) ?? conflicto(r, aplicadas.keys(), visibles)
    if (choque && !bloqueos.has(r.promocionId)) incompatibles = true
    const { maximo, motivo, folio } = capacidad(r, c, boletos.length, asientos, piezas, usados, folios, tarjeta)
    const razon = choque ?? (maximo === 0 ? motivo ?? 'Esta promoción no aplica a tu compra.' : null)
    return evaluada(r, { maximo: razon ? 0 : maximo, estado: razon ? 'bloqueada' : 'disponible', motivo: razon, folioId: folio?.folioId ?? null })
  })
  const descuento = [...porAsiento.values()].reduce((sum, d) => sum + d, 0) + dulceria.total
  return { promociones, descuento, descuentoDulceria: dulceria.total, descuentoAsientos: porAsiento, incompatibles }
}

/** Tarjeta Mastercard: 16 dígitos, prefijo 51-55 o 2221-2720 y dígito verificador (Luhn). */
export function errorTarjeta(numero: string): string | null {
  const d = numero.replace(/[\s-]/g, '')
  if (!/^\d{16}$/.test(d)) return 'Escribe los 16 dígitos de tu tarjeta.'
  const dos = Number(d.slice(0, 2))
  const cuatro = Number(d.slice(0, 4))
  if (!((dos >= 51 && dos <= 55) || (cuatro >= 2221 && cuatro <= 2720))) return 'La tarjeta no es Mastercard.'
  let suma = 0
  for (let i = 0; i < 16; i++) {
    let n = Number(d[15 - i])
    if (i % 2 === 1) n = n * 2 > 9 ? n * 2 - 9 : n * 2
    suma += n
  }
  return suma % 10 === 0 ? null : 'Revisa el número de tu tarjeta.'
}
