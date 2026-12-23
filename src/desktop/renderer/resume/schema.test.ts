import { expect, it } from 'vitest'
import { resumeSchema } from './schema'

const resume: resumeSchema = {
  name: '김지훈',
  email: 'jh@example.com',
  introduction: { type: 'doc', content: [{ type: 'paragraph' }] },
  sections: [
    {
      sectionId: crypto.randomUUID(),
      type: 'project',
      items: [
        {
          itemId: crypto.randomUUID(),
          name: '결제 개선',
          description: {
            type: 'doc',
            content: [
              {
                type: 'paragraph',
                content: [{ type: 'text', text: '개선', marks: [{ type: 'bold' }] }],
              },
            ],
          },
        },
      ],
    },
    { sectionId: crypto.randomUUID(), type: 'experience', items: [] },
  ],
}

it('섹션 순서와 UUID, 서식을 유지한다', () => {
  const input = { ...resume, sections: [...resume.sections].reverse() }
  expect(resumeSchema.parse(JSON.parse(JSON.stringify(input)))).toEqual(input)
})

it('입력 오류를 각 필드에 연결한다', () => {
  const input = structuredClone(resume)
  input.name = ''
  input.email = 'jh@'
  input.sections[0].items[0].name = '  '
  expect(resumeSchema.safeParse(input).error?.issues.map((issue) => issue.path)).toEqual([
    ['name'],
    ['email'],
    ['sections', 0, 'items', 0, 'name'],
  ])
})

it.each([
  { type: 'paragraph' },
  { type: 'doc', content: [{ type: 'text', text: '잘못된 위치' }] },
  { type: 'doc', content: [{ type: 'unknown' }] },
])('유효하지 않은 편집 문서를 거절한다 (%j)', (introduction) => {
  expect(resumeSchema.safeParse({ ...resume, introduction }).success).toBe(false)
})

it('섹션과 항목의 잘못된 UUID를 거절한다', () => {
  const input = structuredClone(resume)
  input.sections[0].sectionId = 'section'
  input.sections[0].items[0].itemId = 'item'
  expect(resumeSchema.safeParse(input).error?.issues).toHaveLength(2)
})
