/** Barra de cines: cada cine elegido en su propia burbuja, con botón para quitarlo. La preferencia se guarda en el navegador. */
import { MapPin, Plus, RefreshCw, X } from 'lucide-react'
import { appStore, useAppStore } from '@/app/stores/app'
import { useServices } from '@/app/services'
import { confirmComplexChange } from '@/features/checkout/orderGuard'
import ComplexName from '@/shared/ui/ComplexName'
import styles from './ComplexBar.module.css'

export default function ComplexBar() {
  const selected = useAppStore(state => state.selectedComplexes)
  const city = useAppStore(state => state.selectedCity)
  const askForComplexes = useAppStore(state => state.askForComplexes)
  const removeComplex = useAppStore(state => state.removeComplex)
  // En la Dulcería se compra en un solo cine: el botón cambia el cine en lugar de agregar otro.
  const single = useAppStore(state => state.singleComplex)
  const { checkout } = useServices()

  async function remove(id: string) {
    const next = appStore.getState().selectedComplexIds.filter(item => item !== id)
    if (await confirmComplexChange(next, checkout)) removeComplex(id)
  }

  return (
    <div className={styles.bar} data-chrome="">
      <div className={`container wide ${styles.inner}`}>
        <MapPin size={18} aria-hidden="true" className={styles.pin} />
        {selected.length
          ? (
            <>
              <span className={`${styles.label} ${styles.cityLabel}`}>{single ? 'Tu cine' : 'Tus cines'} en <strong>{city}</strong>:</span>
              <ul className={styles.bubbles} role="list" aria-label="Cines elegidos">
                {selected.map(complex => (
                  <li key={complex.id} className={styles.bubble}>
                    <button type="button" className={styles.name} aria-haspopup="dialog" title={`Cambiar cines (${complex.name})`} onClick={() => askForComplexes()}><ComplexName complex={complex} /></button>
                    <button type="button" className={styles.remove} aria-label={`Quitar ${complex.name}`} onClick={() => void remove(complex.id)}><X size={14} /></button>
                  </li>
                ))}
              </ul>
              <button type="button" className={styles.add} aria-haspopup="dialog" aria-label={single ? 'Cambiar cine' : 'Agregar o cambiar cines'} onClick={() => askForComplexes()}>
                {single ? <RefreshCw size={15} /> : <Plus size={16} />} <span className={styles.addText}>{single ? 'Cambiar cine' : 'Agregar o cambiar'}</span>
              </button>
            </>
          )
          : (
            <>
              <span className={styles.label}>Elige un cine para ver horarios y comprar boletos.</span>
              <button type="button" className={`${styles.add} ${styles.strong}`} aria-haspopup="dialog" onClick={() => askForComplexes()}><Plus size={16} /> Elegir cine</button>
            </>
          )}
      </div>
    </div>
  )
}
