import { DragDropProvider } from '@dnd-kit/react'
import { isSortable } from '@dnd-kit/react/sortable'
import type { ReactNode } from 'react'
import SortableItem from './SortableItem'

export default function Sortable<T extends { id: string; label: string }>({
  items,
  onMove,
  itemClassName,
  children,
}: {
  items: readonly T[]
  onMove: (from: number, to: number) => void
  itemClassName: string
  children: (item: T, handle: ReactNode) => ReactNode
}) {
  return (
    <DragDropProvider
      onDragEnd={({ canceled, operation: { source } }) => {
        if (!canceled && isSortable(source) && source.initialIndex !== source.index)
          onMove(source.initialIndex, source.index)
      }}
    >
      {items.map((item, index) => (
        <SortableItem
          key={item.id}
          id={item.id}
          index={index}
          disabled={items.length < 2}
          className={itemClassName}
          label={item.label}
        >
          {(handle) => children(item, handle)}
        </SortableItem>
      ))}
    </DragDropProvider>
  )
}
