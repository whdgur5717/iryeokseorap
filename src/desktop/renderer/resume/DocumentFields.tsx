import { Button, HStack, Icon, TextField, VStack } from '@jongh/ui'
import { Plus } from 'lucide-react'
import { Controller, useFieldArray, useFormContext } from 'react-hook-form'
import EntryActions from './EntryActions'
import RichText from '../components/RichText'
import type { resumeSchema } from './schema'
import SectionFields from './SectionFields'
import styles from './Editor.module.css'

export default function DocumentFields() {
  const {
    control,
    register,
    getValues,
    formState: { errors },
  } = useFormContext<resumeSchema>()
  const { fields, append, remove, move } = useFieldArray({ control, name: 'sections' })
  return (
    <VStack gap="6" className={styles.document}>
      <section>
        <h2>기본 정보</h2>
        <div className={styles.identity}>
          <TextField
            id="person-name"
            label="이름"
            required
            {...register('name')}
            status={errors.name ? 'negative' : undefined}
            helperText={errors.name?.message}
          />
          <TextField
            id="person-email"
            label="이메일"
            type="email"
            required
            {...register('email')}
            status={errors.email ? 'negative' : undefined}
            helperText={errors.email?.message}
          />
        </div>
      </section>
      <section>
        <h2>소개</h2>
        <Controller
          control={control}
          name="introduction"
          render={({ field }) => (
            <RichText
              label="소개"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          )}
        />
      </section>
      {fields.map((section, index) => {
        const title = section.type === 'experience' ? '경력' : '프로젝트'
        return (
          <section key={section.id}>
            <HStack align="center" justify="space-between">
              <h2>{title}</h2>
              <EntryActions
                label={title + ' 전체'}
                index={index}
                count={fields.length}
                move={move}
                remove={remove}
                description={() => {
                  const items = getValues(`sections.${index}.items`)
                  return items.length === 1 && items[0].name.trim()
                    ? items[0].name
                    : `${title} ${items.length}개`
                }}
              />
            </HStack>
            <SectionFields index={index} title={title} />
          </section>
        )
      })}
      <HStack gap="2" wrap>
        {(['experience', 'project'] as const).map((type) => (
          <Button
            size="sm"
            variant="outline"
            key={type}
            id={'add-' + type}
            onClick={() =>
              append({
                type,
                sectionId: crypto.randomUUID(),
                items: [
                  {
                    itemId: crypto.randomUUID(),
                    name: '',
                    description: { type: 'doc', content: [{ type: 'paragraph' }] },
                  },
                ],
              })
            }
          >
            <Icon svg={Plus} size={16} />
            {type === 'experience' ? '경력' : '프로젝트'} 섹션 추가
          </Button>
        ))}
      </HStack>
    </VStack>
  )
}
