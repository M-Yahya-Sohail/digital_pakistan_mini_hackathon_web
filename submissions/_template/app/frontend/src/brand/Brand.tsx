import basket from './basket.svg?inline'
import { useApp } from '../shared/ui'
export { basket }

export function Brand() {
  const { ur } = useApp()
  return (
    <span className="brand">
      <img width="48" height="48" src={basket} alt="" />
      <span>{ur ? 'رزق بازار' : 'Rizq Bazaar'}</span>
    </span>
  )
}
