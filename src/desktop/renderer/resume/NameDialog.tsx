import { Button, Dialog, HStack, TextField, VStack } from '@jongh/ui'
import type { OverlayAsyncControllerComponent } from 'overlay-kit'
import { useState, type ComponentProps, type ReactNode } from 'react'

export default function NameDialog({
  title,
  description,
  isOpen,
  close,
  unmount,
}: ComponentProps<OverlayAsyncControllerComponent<string | null>> & {
  title: string
  description: ReactNode
}) {
  const [name, setName] = useState('')

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) close(null)
      }}
    >
      <Dialog.Content onCloseAutoFocus={unmount}>
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Description>{description}</Dialog.Description>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim()) close(name.trim())
          }}
        >
          <VStack gap="4" mt="4">
            <TextField
              id="new-name"
              label="버전 이름"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="off"
            />
            <Dialog.Footer>
              <HStack justify="end" gap="2" wrap>
                <Dialog.Close asChild>
                  <Button type="button" variant="outline">
                    취소
                  </Button>
                </Dialog.Close>
                <Button type="submit" disabled={!name.trim()}>
                  만들기
                </Button>
              </HStack>
            </Dialog.Footer>
          </VStack>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  )
}
