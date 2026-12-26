import { Button, Dialog, HStack, TextField, VStack } from '@jongh/ui'
import type { OverlayAsyncControllerComponent } from 'overlay-kit'
import { useState, type ComponentProps } from 'react'

export default function CreateWorkspaceDialog({
  isOpen,
  close,
  unmount,
}: ComponentProps<OverlayAsyncControllerComponent<string | null>>) {
  const [name, setName] = useState('')

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) close(null)
      }}
    >
      <Dialog.Content onCloseAutoFocus={unmount} aria-describedby={undefined}>
        <Dialog.Title>새 작업 공간</Dialog.Title>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim()) close(name.trim())
          }}
        >
          <VStack gap="4" mt="4">
            <TextField
              id="workspace-name"
              label="작업 공간 이름"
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
                  저장 위치 선택
                </Button>
              </HStack>
            </Dialog.Footer>
          </VStack>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  )
}
