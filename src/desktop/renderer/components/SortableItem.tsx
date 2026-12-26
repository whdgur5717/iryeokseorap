import { useSortable } from '@dnd-kit/react/sortable'
import { Button, Icon } from '@jongh/ui'
import { GripVertical } from 'lucide-react'
import type { ReactNode } from 'react'
import styles from './Controls.module.css'

export default function SortableItem({
  id,
  index,
  disabled,
  label,
  className,
  children,
}: {
  id: string
  index: number
  disabled: boolean
  label: string
  className: string
  children: (handle: ReactNode) => ReactNode
}) {
  const { ref, handleRef } = useSortable({ id, index, disabled })
  return (
    <div ref={disabled ? undefined : ref} className={className}>
      {children(
        disabled ? null : (
          <Button
            type="button"
            variant="link"
            size="sm"
            ref={handleRef}
            aria-label={label + ' 순서 변경'}
            title="드래그하거나 스페이스바를 누른 뒤 방향키로 이동"
            className={styles.grip}
          >
            <Icon svg={GripVertical} size={16} />
          </Button>
        ),
      )}
    </div>
  )
}
