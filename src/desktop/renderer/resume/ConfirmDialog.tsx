import { Button, Dialog, HStack } from '@jongh/ui'
import type { ComponentProps, ReactNode } from 'react'
import type { OverlayAsyncControllerComponent } from 'overlay-kit'

export default function ConfirmDialog({
  isOpen,
  close,
  unmount,
  title,
  description,
  cancel = '취소',
  confirm,
  destructive = false,
}: ComponentProps<OverlayAsyncControllerComponent<boolean>> & {
  title: string
  description: ReactNode
  cancel?: string
  confirm: string
  destructive?: boolean
}) {
  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) close(false)
      }}
    >
      <Dialog.Content onCloseAutoFocus={unmount}>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Description>{description}</Dialog.Description>
        <Dialog.Footer>
          <HStack justify="end" gap="2" wrap mt="4">
            <Dialog.Close asChild>
              <Button variant="outline">{cancel}</Button>
            </Dialog.Close>
            <Button
              id="confirm-action"
              variant={destructive ? 'destructive' : 'primary'}
              onClick={() => close(true)}
            >
              {confirm}
            </Button>
          </HStack>
        </Dialog.Footer>
      </Dialog.Content>
    </Dialog.Root>
  )
}
