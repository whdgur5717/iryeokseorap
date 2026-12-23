import { Button, HStack, Icon, TextField, VStack } from '@jongh/ui'
import { Plus } from 'lucide-react'
import { Controller, useFieldArray, useFormContext } from 'react-hook-form'
import controls from '../components/Controls.module.css'
import RichText from '../components/RichText'
import type { resumeSchema } from './schema'
import EntryActions from './EntryActions'
import styles from './Editor.module.css'

export default function SectionFields({
  index,
  title,
}: {
  index: number
  title: '경력' | '프로젝트'
}) {
  const {
    control,
    register,
    getValues,
    formState: { errors },
  } = useFormContext<resumeSchema>()
  const { fields, append, remove, move } = useFieldArray({
    control,
    name: `sections.${index}.items`,
  })
  return (
    <VStack gap="3">
      {fields.map((item, i) => {
        const error = errors.sections?.[index]?.items?.[i]?.name
        return (
          <VStack key={item.id} gap="3" className={styles.entry}>
            <HStack align="center" justify="space-between">
              <label htmlFor={item.itemId}>{title === '경력' ? '회사명' : '프로젝트명'}</label>
              {fields.length > 1 && (
                <EntryActions
                  label={title + ' ' + (i + 1)}
                  index={i}
                  count={fields.length}
                  move={move}
                  remove={remove}
                  description={() =>
                    getValues(`sections.${index}.items.${i}.name`).trim() || title + ' ' + (i + 1)
                  }
                />
              )}
            </HStack>
            <TextField
              id={item.itemId}
              required
              {...register(`sections.${index}.items.${i}.name`)}
              status={error ? 'negative' : undefined}
              helperText={error?.message}
            />
            <Controller
              control={control}
              name={`sections.${index}.items.${i}.description`}
              render={({ field }) => (
                <RichText
                  label={title + ' ' + (i + 1) + ' 상세'}
                  placeholder={title === '경력' ? '주요 업무와 성과' : '역할과 성과'}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                />
              )}
            />
          </VStack>
        )
      })}
      <Button
        variant="link"
        className={controls.addItem}
        size="sm"
        onClick={() =>
          append({
            itemId: crypto.randomUUID(),
            name: '',
            description: { type: 'doc', content: [{ type: 'paragraph' }] },
          })
        }
      >
        <Icon svg={Plus} size={16} />
        {title} 추가
      </Button>
    </VStack>
  )
}
