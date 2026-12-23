import { useState } from 'react'
import { usePanelRef } from 'react-resizable-panels'

export default function useAppShellPanel(side: 'start' | 'end') {
  const panelRef = usePanelRef()
  const [open, setExpanded] = useState(true)

  function syncOpen() {
    if (panelRef.current) setExpanded(!panelRef.current.isCollapsed())
  }

  return {
    side,
    open,
    panelRef,
    setOpen(next: boolean) {
      if (next) panelRef.current?.expand()
      else panelRef.current?.collapse()
      syncOpen()
    },
    onResize: syncOpen,
  }
}
