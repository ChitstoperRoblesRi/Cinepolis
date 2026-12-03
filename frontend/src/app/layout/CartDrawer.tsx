/**
 * Carrito lateral: el mismo «Tu pedido» de la Dulcería (`OrderPanel`). El apartado de los boletos dura mientras
 * el cliente esté activo (ver `InactivityGuard`).
 */
import { useNavigate } from 'react-router'
import BaseDialog from '@/shared/ui/BaseDialog'
import OrderPanel, { EmptyCart } from '@/features/checkout/OrderPanel'

export default function CartDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  function go(path: string) {
    onClose()
    void navigate(path)
  }
  return (
    <BaseDialog open={open} label="Tu pedido" side="right" onClose={onClose} header={<h2>Tu pedido</h2>}>
      <OrderPanel go={go} onClose={onClose} empty={<EmptyCart go={go} />} />
    </BaseDialog>
  )
}
