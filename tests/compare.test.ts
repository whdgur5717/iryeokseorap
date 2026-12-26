import { expect, it } from 'vitest'
import { compare, defaultPair, snapshots } from '../src/desktop/renderer/demo/compare'
import { initial, version } from '../src/desktop/renderer/demo/data'

const [v1, v2] = initial.posts[0].versions

it('v1과 v2의 실제 변경 줄을 비교하고 반대 방향에서는 추가와 삭제를 바꾼다', () => {
  expect(compare(v1.saved, v2.saved)).toMatchObject({ added: 3, removed: 1 })
  expect(compare(v2.saved, v1.saved)).toMatchObject({ added: 1, removed: 3 })
  expect(compare(v1.saved, v2.saved).groups[2].rows.find((row) => row.changed)).toEqual({
    before: [],
    after: [v2.saved.jobs[0].details.toString().split('\n')[0]],
    changed: true,
  })
})

it('일반 텍스트와 동일한 문단은 무시하고 서식만 달라진 경우는 표시한다', () => {
  const resume = { ...v1.saved, intro: '결제' }
  const item = { type: 'text', text: '결제', marks: [] as { type: string }[] }
  const rich = {
    ...resume,
    intro: { type: 'doc', content: [{ type: 'paragraph', content: [item] }] },
  }
  expect(compare(resume, rich)).toMatchObject({ added: 0, removed: 0 })
  item.marks.push({ type: 'bold' })
  expect(compare(resume, rich).groups[1].rows).toEqual([
    { before: ['결제'], after: ['**결제**'], changed: true },
  ])
})

it('초안, 이전 저장본, 이전 버전 순으로 비교 기준을 선택한다', () => {
  const current = version('수정본', v2.saved)
  expect(defaultPair(snapshots([v1, current]), 1)).toEqual([0, 1])
  current.history.push({ time: '어제', content: v1.saved })
  expect(defaultPair(snapshots([v1, current]), 1)).toEqual([2, 1])
  current.draft = { ...current.saved, name: '수정' }
  expect(defaultPair(snapshots([v1, current]), 1)).toEqual([1, 2])
  expect(defaultPair(snapshots([v1]), 0)).toEqual([0, 0])
})
