import type { ReactNode } from 'react'
import { Panel, Separator } from 'react-resizable-panels'
import type useAppShellPanel from './useAppShellPanel'
import styles from './AppShell.module.css'

interface AppShellPanelProps {
  panel: ReturnType<typeof useAppShellPanel>
  label: string
  resizable: {
    defaultSize: number
    minSize: number
    maxSize: number
  }
  children: ReactNode
}

export default function AppShellPanel({ panel, label, resizable, children }: AppShellPanelProps) {
  return (
    <>
      {panel.side === 'end' && <Separator className={styles.appShellHandle} aria-label={label} />}
      <Panel
        id={panel.side}
        {...resizable}
        groupResizeBehavior="preserve-pixel-size"
        collapsible
        panelRef={panel.panelRef}
        style={{ overflow: 'hidden' }}
        onResize={panel.onResize}
      >
        <aside
          className={styles.appShellPanel}
          aria-label={label}
          inert={!panel.open}
          style={{ minWidth: resizable.minSize }}
        >
          {children}
        </aside>
      </Panel>
      {panel.side === 'start' && <Separator className={styles.appShellHandle} aria-label={label} />}
    </>
  )
}
