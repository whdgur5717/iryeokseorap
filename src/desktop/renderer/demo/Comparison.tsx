import { useState } from 'react'
import { Button, Checkbox, HStack, Icon, IconChevronLeftLine, Select } from '@jongh/ui'
import SelectField from '../components/SelectField'
import { compare, defaultPair, snapshots, type Version } from './compare'
import styles from './Comparison.module.css'

interface ComparisonProps {
  company: string
  versions: Version[]
  index: number
  onClose: () => void
}

export default function Comparison({ company, versions, index, onClose }: ComparisonProps) {
  const options = snapshots(versions)
  const [[from, to], select] = useState(() => defaultPair(options, index))
  const [onlyChanges, setOnlyChanges] = useState(true)
  const [inline, setInline] = useState(false)
  const { groups, added, removed } = compare(options[from].content, options[to].content)
  return (
    <div className={styles.page}>
      <HStack className={styles.header} align="center" gap="4" px="4">
        <Button size="sm" variant="secondary" onClick={onClose}>
          <Icon svg={IconChevronLeftLine} size={16} />
          편집으로
        </Button>
        <strong>{company} 이력서 비교</strong>
        <HStack gap="3" className={styles.counts} aria-live="polite">
          <span>−{removed}줄</span>
          <span>+{added}줄</span>
        </HStack>
      </HStack>
      <main className={styles.body}>
        <div className={styles.sources}>
          {(['기준', '비교 대상'] as const).map((title, i) => (
            <SelectField
              key={title}
              id={i === 0 ? 'compare-from' : 'compare-to'}
              label={title}
              value={String(i === 0 ? from : to)}
              onValueChange={(value) =>
                select(i === 0 ? [Number(value), to] : [from, Number(value)])
              }
            >
              {options.map((option, n) => (
                <Select.Item key={option.id} value={String(n)}>
                  {option.label}
                </Select.Item>
              ))}
            </SelectField>
          ))}
          <button
            className={styles.swap}
            aria-label="비교 방향 바꾸기"
            title="비교 방향 바꾸기"
            onClick={() => select([to, from])}
          >
            ⇄
          </button>
        </div>
        <HStack justify="space-between" align="center" gap="2" wrap>
          <Checkbox label="변경된 줄만" checked={onlyChanges} onCheckedChange={setOnlyChanges} />
          <HStack gap="1">
            <Button
              size="sm"
              variant={inline ? 'secondary' : 'primary'}
              aria-pressed={!inline}
              onClick={() => setInline(false)}
            >
              나란히
            </Button>
            <Button
              size="sm"
              variant={inline ? 'primary' : 'secondary'}
              aria-pressed={inline}
              onClick={() => setInline(true)}
            >
              한 줄씩
            </Button>
          </HStack>
        </HStack>
        {!added && !removed && (
          <p className={styles.empty} role="status">
            {options.length === 1
              ? '아직 비교할 기록이 없습니다. 본문을 수정하거나 새 버전을 만들어 보세요.'
              : '두 본문의 내용이 같습니다.'}
          </p>
        )}
        {groups.map(({ title, rows }) => {
          if (onlyChanges && !rows.some((row) => row.changed)) return null
          return (
            <section className={styles.section} key={title}>
              <h2>{title}</h2>
              {rows.map(({ before, after, changed }, i) => {
                if (onlyChanges && !changed) return null
                return (
                  <div className={inline ? undefined : styles.pair} key={i}>
                    <div className={changed ? styles.removed : undefined}>
                      {before.map((line, n) => (
                        <p key={n}>{line}</p>
                      ))}
                    </div>
                    {(!inline || changed) && (
                      <div className={changed ? styles.added : undefined}>
                        {after.map((line, n) => (
                          <p key={n}>{line}</p>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </section>
          )
        })}
      </main>
    </div>
  )
}
