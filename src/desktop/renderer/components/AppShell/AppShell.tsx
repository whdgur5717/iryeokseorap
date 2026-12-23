import type { ReactNode } from 'react'
import { Group, Panel } from 'react-resizable-panels'
import styles from './AppShell.module.css'

interface AppShellProps {
  header?: ReactNode
  sidebar?: ReactNode
  aside?: ReactNode
  footer?: ReactNode
  children: ReactNode
}

export default function AppShell({ header, sidebar, children, aside, footer }: AppShellProps) {
  return (
    <div className={styles.appShell}>
      {header}
      <Group className={styles.appShellBody}>
        {sidebar}
        <Panel id="main" minSize="35%">
          <main className={styles.appShellMain}>{children}</main>
        </Panel>
        {aside}
      </Group>
      {footer}
    </div>
  )
}
