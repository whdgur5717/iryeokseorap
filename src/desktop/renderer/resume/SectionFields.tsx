import { Button, Icon } from '@jongh/ui'
import { Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import Sortable from '../components/Sortable'
import styles from './DocumentFields.module.css'

export default function SectionFields({
  title,
  items,
  onAdd,
  onMove,
}: {
  title: string
  items: { id: string; label: string; fields: ReactNode; actions: ReactNode }[]
  onAdd: () => void
  onMove: (from: number, to: number) => void
}) {
  return (
    <>
      <div className={styles.heading}>
        <h2>{title}</h2>
        <Button variant="link" size="sm" aria-label={title + ' 추가'} onClick={onAdd}>
          <Icon svg={Plus} size={16} />
          추가
        </Button>
      </div>
      <Sortable items={items} onMove={onMove} itemClassName={styles.entry}>
        {(item, handle) => (
          <>
            {item.fields}
            <div className={styles.actions}>
              {item.actions}
              {handle}
            </div>
          </>
        )}
      </Sortable>
    </>
  )
}
