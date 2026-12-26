import { Button, Icon, TextField } from '@jongh/ui'
import { Mail, Plus, UserRound } from 'lucide-react'
import { useState } from 'react'
import {
  Controller,
  FieldArray,
  useFieldArray,
  useFormContext,
  type UseFieldArrayReturn,
} from 'react-hook-form'
import RichText from '../components/RichText'
import RemoveButton from './RemoveButton'
import type { resumeSchema } from './schema'
import SectionFields from './SectionFields'
import SectionNavigation from './SectionNavigation'
import { newItem, sections, sectionTitle, sectionTypes } from './sections'
import styles from './DocumentFields.module.css'

const profile = { id: 'basic', title: '기본 정보', icon: UserRound }

export default function ResumeForm() {
  const {
    control,
    register,
    getValues,
    formState: { errors },
  } = useFormContext<resumeSchema>()
  const { fields, append, remove, move } = useFieldArray({ control, name: 'sections' })
  const [active, setActive] = useState(profile.id)

  const options = sectionTypes.map((type) => ({
    id: type,
    title: sections[type].title,
    icon: sections[type].icon,
    onSelect: () =>
      append(
        { type, sectionId: crypto.randomUUID(), items: [newItem()] },
        { focusName: `sections.${fields.length}.items.0.name` },
      ),
  }))

  const groups = fields.map(({ sectionId, type }, index) => {
    const title = sectionTitle(fields, index)
    const label = title + ' 전체'
    return {
      id: sectionId,
      title,
      label,
      icon: sections[type].icon,
      actions: (
        <RemoveButton
          label={label}
          description={() => {
            const items = getValues(`sections.${index}.items`)
            return items.length === 1 && items[0].name.trim()
              ? items[0].name
              : `${sections[type].title} ${items.length}개`
          }}
          onRemove={() => remove(index)}
        />
      ),
    }
  })

  function renderItems(
    index: number,
    {
      fields: items,
      append,
      remove,
      move,
    }: UseFieldArrayReturn<resumeSchema, `sections.${number}.items`>,
  ) {
    const { name, description } = sections[fields[index].type]
    return (
      <SectionFields
        title={groups[index].title}
        onAdd={() =>
          append(newItem(), { focusName: `sections.${index}.items.${items.length}.name` })
        }
        onMove={move}
        items={items.map(({ id, itemId }, i) => {
          const label = groups[index].title + ' ' + (i + 1)
          const error = errors.sections?.[index]?.items?.[i]?.name
          const path = `sections.${index}.items.${i}` as const
          return {
            id,
            label,
            fields: (
              <>
                <TextField
                  id={itemId}
                  {...name}
                  required
                  {...register(`${path}.name`)}
                  status={error ? 'negative' : undefined}
                  helperText={error?.message}
                />
                <Controller
                  control={control}
                  name={`${path}.description`}
                  render={({ field }) => (
                    <RichText
                      label={label + ' 상세'}
                      {...description}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                    />
                  )}
                />
              </>
            ),
            actions: items.length > 1 && (
              <RemoveButton
                label={label}
                description={() => getValues(`${path}.name`).trim() || label}
                onRemove={() => remove(i)}
              />
            ),
          }
        })}
      />
    )
  }

  return (
    <div
      className={styles.canvas}
      onFocusCapture={(event) => {
        const section = event.target.closest('section')
        if (section?.id) setActive(section.id)
      }}
      onScroll={({ currentTarget }) => {
        const top = currentTarget.getBoundingClientRect().top + currentTarget.clientHeight / 4
        const cards = Array.from(currentTarget.querySelectorAll('section[id]'))
        const current =
          currentTarget.scrollTop + currentTarget.clientHeight >= currentTarget.scrollHeight - 1
            ? cards.at(-1)
            : cards.reverse().find((card) => card.getBoundingClientRect().top <= top)
        if (current) setActive(current.id)
      }}
    >
      <SectionNavigation
        title="이력서 구성"
        first={profile}
        items={groups}
        options={options}
        onMove={move}
        active={groups.some(({ id }) => id === active) ? active : profile.id}
      />
      <div className={styles.sheet}>
        <section
          id={profile.id}
          aria-label={profile.title}
          className={styles.profile}
          tabIndex={-1}
        >
          <div className={styles.name}>
            <TextField
              id="person-name"
              aria-label="이름"
              placeholder="이름"
              required
              {...register('name')}
              status={errors.name ? 'negative' : undefined}
              helperText={errors.name?.message}
            />
          </div>
          <TextField
            id="person-email"
            aria-label="이메일"
            placeholder="이메일 주소"
            type="email"
            required
            leadingAddon={<Icon svg={Mail} size={16} color="fg.neutral.subtle" />}
            {...register('email')}
            status={errors.email ? 'negative' : undefined}
            helperText={errors.email?.message}
          />
          <Controller
            control={control}
            name="introduction"
            render={({ field }) => (
              <RichText
                label="소개"
                heading="간단 소개"
                placeholder="주요 경험과 강점을 간단히 소개해 주세요."
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
              />
            )}
          />
        </section>
        {groups.map(({ id, title }, index) => (
          <section key={id} id={id} aria-label={title} tabIndex={-1}>
            <FieldArray
              control={control}
              name={`sections.${index}.items`}
              render={(items) => renderItems(index, items)}
            />
          </section>
        ))}
        {options.map(({ id, title, onSelect }) =>
          fields.some((section) => section.type === id) ? null : (
            <Button
              key={id}
              id={'add-' + id}
              type="button"
              variant="outline"
              className={styles.emptySection}
              aria-label={title + ' 섹션 추가'}
              onClick={onSelect}
            >
              {title}
              <span>
                <Icon svg={Plus} size={16} />
                추가
              </span>
            </Button>
          ),
        )}
      </div>
    </div>
  )
}
