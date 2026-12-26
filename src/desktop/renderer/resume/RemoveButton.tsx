import { Trash2 } from 'lucide-react'
import { overlay } from 'overlay-kit'
import IconButton from '../components/IconButton'
import ConfirmDialog from './ConfirmDialog'

export default function RemoveButton({
  label,
  description,
  onRemove,
}: {
  label: string
  description: () => string
  onRemove: () => void
}) {
  return (
    <IconButton
      icon={Trash2}
      aria-label={label + ' 삭제'}
      onClick={async () => {
        if (
          await overlay.openAsync<boolean>((props) => (
            <ConfirmDialog
              {...props}
              title={label + ' 삭제'}
              description={description()}
              confirm="삭제"
              destructive
            />
          ))
        )
          onRemove()
      }}
    />
  )
}
