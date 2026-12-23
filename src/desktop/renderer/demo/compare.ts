import text from '../../../domain/resume/text'
import { diffArrays, type ArrayChange } from 'diff'
import type { Resume, version } from './data'

export type Version = ReturnType<typeof version>

export function snapshots(versions: Version[]) {
  return versions.flatMap(({ label, draft, saved, history }, index) => {
    const name = `v${index + 1} · ${label}`
    return [
      { id: `${index}:saved`, label: name + ' · 저장본', content: saved },
      ...(JSON.stringify(draft) === JSON.stringify(saved)
        ? []
        : [{ id: `${index}:draft`, label: name + ' · 편집 중', content: draft }]),
      ...history.map(({ time, content }, n) => ({
        id: `${index}:${n}`,
        label: `${name} · ${time} 저장 전 (${history.length - n})`,
        content,
      })),
    ]
  })
}

export function defaultPair(options: ReturnType<typeof snapshots>, index: number) {
  const saved = options.findIndex((option) => option.id === index + ':saved')
  if (options[saved + 1]?.id === index + ':draft') return [saved, saved + 1]
  if (options[saved + 1]?.id === index + ':0') return [saved + 1, saved]
  if (index === 0) return [0, options.length > 1 ? 1 : 0]
  return [options.findIndex((option) => option.id === index - 1 + ':saved'), saved]
}

function sections(resume: Resume) {
  return [
    [resume.name, resume.title, resume.email, resume.phone, resume.link],
    text(resume.intro).split('\n'),
    resume.jobs.flatMap((job) => [
      [job.company, job.role, job.period].join(' · '),
      ...text(job.details).split('\n'),
    ]),
    [resume.skills],
  ]
}

function rows(changes: ArrayChange<string>[]) {
  const result: { before: string[]; after: string[]; changed: boolean }[] = []
  for (const change of changes) {
    if (change.added && result.at(-1)?.after.length === 0) {
      result[result.length - 1].after = change.value
    } else {
      result.push({
        before: change.added ? [] : change.value,
        after: change.removed ? [] : change.value,
        changed: change.added || change.removed,
      })
    }
  }
  return result
}

export function compare(before: Resume, after: Resume) {
  const left = sections(before)
  const right = sections(after)
  let added = 0
  let removed = 0
  const groups = ['기본 정보', '소개', '경력', '기술'].map((title, i) => {
    const changes = diffArrays(left[i], right[i])
    for (const change of changes) {
      if (change.removed) removed += change.count
      if (change.added) added += change.count
    }
    return { title, rows: rows(changes) }
  })
  return { groups, added, removed }
}
