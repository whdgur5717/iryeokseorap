import { Button, Icon, type IconProps } from '@jongh/ui'
import type { ComponentProps } from 'react'
import styles from './Controls.module.css'

export default function IconButton({
  icon,
  size = 16,
  ...props
}: Omit<ComponentProps<typeof Button>, 'children' | 'variant' | 'size'> & {
  'aria-label': string
  icon: IconProps['svg']
  size?: IconProps['size']
}) {
  return (
    <Button type="button" variant="outline" size="sm" className={styles.tool} {...props}>
      <Icon svg={icon} size={size} />
    </Button>
  )
}
