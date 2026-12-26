import { Button, Icon, type IconProps } from '@jongh/ui'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/react/menu'
import { Plus } from 'lucide-react'
import { use, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Sortable from '../components/Sortable'
import SectionPanel from './sectionPanel'
import styles from './DocumentFields.module.css'

type Entry = { id: string; title: string; icon: IconProps['svg'] }

export default function SectionNavigation({
  title,
  first,
  items,
  options,
  active,
  onMove,
}: {
  title: string
  first: Entry
  items: (Entry & { label: string; actions: ReactNode })[]
  options: (Entry & { onSelect: () => void })[]
  active: string
  onMove: (from: number, to: number) => void
}) {
  const panel = use(SectionPanel)
  if (!panel) return null

  function link({ id, title, icon }: Entry) {
    return (
      <button
        type="button"
        className={styles.jump}
        aria-current={active === id ? 'location' : undefined}
        onClick={() => {
          const section = document.getElementById(id)
          section?.focus({ preventScroll: true })
          section?.scrollIntoView({ block: 'start' })
        }}
      >
        <Icon svg={icon} size={16} />
        {title}
      </button>
    )
  }

  return createPortal(
    <nav className={styles.navigation} aria-label={title}>
      <h2>{title}</h2>
      {link(first)}
      <Sortable items={items} onMove={onMove} itemClassName={styles.row}>
        {(item, handle) => (
          <>
            {link(item)}
            <div className={styles.actions}>
              {item.actions}
              {handle}
            </div>
          </>
        )}
      </Sortable>
      <Menu>
        <MenuTrigger render={<Button variant="outline" size="sm" className={styles.addSection} />}>
          <Icon svg={Plus} size={16} />
          섹션 추가
        </MenuTrigger>
        <MenuContent className={styles.menu} sideOffset={4} align="start">
          {options.map(({ id, title, icon, onSelect }) => (
            <MenuItem key={id} value={id} onSelect={onSelect}>
              <Icon svg={icon} size={16} />
              {title}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
    </nav>,
    panel,
  )
}
