import { Icon, Select } from '@jongh/ui'
import { Minus, Plus } from 'lucide-react'
import SelectField from '../components/SelectField'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import type { Version } from '../../../domain/version/model'
import type { RecordRef } from '../../../domain/version/history'
import useHistory from './useHistory'
import RecordLabel from './RecordLabel'
import { trpc } from '../trpc'
import type { resumeSchema } from '../resume/schema'
import { versionRoute } from './versionRoute'
import styles from '../resume/Editor.module.css'

export default function Comparison({
  sessionId,
  versions,
  draft,
  initial,
}: {
  sessionId: string
  versions: Version[]
  draft: resumeSchema
  initial?: RecordRef
}) {
  const { versionId } = versionRoute.useParams()
  const records = useHistory(sessionId, versions)
  const [left, setLeft] = useState(
    initial?.recordId ?? records.find((item) => item.point.versionId === versionId)!.recordId,
  )
  const [right, setRight] = useState('draft')
  const from = records.find((item) => item.recordId === left)!.point
  const to = records.find((item) => item.recordId === right)?.point
  const comparison = useQuery(
    trpc.version.compare.queryOptions({ sessionId, from, to: to ?? draft }),
  )
  const options = records.map((record) => (
    <Select.Item value={record.recordId} key={record.recordId}>
      <RecordLabel version={record.version} message={record.message} date={record.createdAt} />
    </Select.Item>
  ))
  return (
    <div className={styles.document}>
      <div className={styles.identity}>
        <SelectField id="compare-from" label="비교 기준" value={left} onValueChange={setLeft}>
          {options}
        </SelectField>
        <SelectField id="compare-to" label="비교 대상" value={right} onValueChange={setRight}>
          <Select.Item value="draft">현재 편집본</Select.Item>
          {options}
        </SelectField>
      </div>
      {comparison.error ? (
        <p role="alert">이력을 불러오지 못했습니다.</p>
      ) : !comparison.data ? (
        <p>비교 중…</p>
      ) : comparison.data.every((change) => !change.added && !change.removed) ? (
        <p>변경 사항 없음</p>
      ) : (
        <div className={styles.diff} aria-label="본문 변경 사항">
          {comparison.data.map((change, i) => (
            <div key={i} data-added={change.added ? true : change.removed ? false : undefined}>
              {(change.added || change.removed) && (
                <Icon svg={change.added ? Plus : Minus} size={16} />
              )}
              <span>{change.value.join('\n')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
