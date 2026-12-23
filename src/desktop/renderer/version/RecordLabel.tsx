import styles from '../resume/Editor.module.css'

export default function RecordLabel({
  version,
  message,
  date,
}: {
  version?: string
  message: string
  date: string
}) {
  return (
    <span className={styles.record}>
      {version && <span>{version}</span>}
      <strong>{message}</strong>
      <time dateTime={date}>{new Date(date).toLocaleString('ko-KR')}</time>
    </span>
  )
}
