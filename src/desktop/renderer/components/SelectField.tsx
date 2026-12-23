import { Select, VStack } from '@jongh/ui'
import type { ComponentProps } from 'react'
import styles from './Controls.module.css'

type Props = Pick<
  ComponentProps<typeof Select.Root>,
  'value' | 'onValueChange' | 'disabled' | 'children'
> & {
  id: string
  label: string
  placeholder?: string
}

export default function SelectField({ id, label, placeholder, children, ...props }: Props) {
  return (
    <VStack gap="1" className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <Select.Root {...props}>
        <Select.Trigger id={id}>
          <Select.Value placeholder={placeholder} />
        </Select.Trigger>
        <Select.Content className={styles.selectContent}>{children}</Select.Content>
      </Select.Root>
    </VStack>
  )
}
