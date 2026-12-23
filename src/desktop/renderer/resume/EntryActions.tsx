import { HStack } from '@jongh/ui'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { overlay } from 'overlay-kit'
import IconButton from '../components/IconButton'
import ConfirmDialog from './ConfirmDialog'

export default function EntryActions({
  label,
  index,
  count,
  move,
  remove,
  description,
}: {
  label: string
  index: number
  count: number
  move: (from: number, to: number) => void
  remove: (index: number) => void
  description: () => string
}) {
  return (
    <HStack align="center">
      {count > 1 && (
        <>
          <IconButton
            icon={ArrowUp}
            aria-label={label + ' 위로 이동'}
            disabled={index === 0}
            onClick={() => move(index, index - 1)}
          />
          <IconButton
            icon={ArrowDown}
            aria-label={label + ' 아래로 이동'}
            disabled={index === count - 1}
            onClick={() => move(index, index + 1)}
          />
        </>
      )}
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
            remove(index)
        }}
      />
    </HStack>
  )
}
