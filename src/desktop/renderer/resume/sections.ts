import { BriefcaseBusiness, FolderKanban } from 'lucide-react'
import { resumeSchema } from './schema'

export const sectionTypes = resumeSchema.shape.sections.element.shape.type.options

export const sections = {
  experience: {
    title: '경력',
    icon: BriefcaseBusiness,
    name: { label: '회사명', placeholder: '회사 이름' },
    description: {
      heading: '주요 업무 및 성과',
      placeholder: '담당한 업무와 그 결과를 작성해 주세요.',
    },
  },
  project: {
    title: '프로젝트',
    icon: FolderKanban,
    name: { label: '프로젝트명', placeholder: '프로젝트 이름' },
    description: {
      heading: '역할 및 성과',
      placeholder: '프로젝트에서 맡은 역할과 기여한 내용을 작성해 주세요.',
    },
  },
}

export function sectionTitle(fields: resumeSchema['sections'], index: number) {
  const field = fields[index]
  const matching = fields.filter(({ type }) => type === field.type)
  return matching.length === 1
    ? sections[field.type].title
    : `${sections[field.type].title} ${matching.indexOf(field) + 1}`
}

export function newItem(): resumeSchema['sections'][number]['items'][number] {
  return {
    itemId: crypto.randomUUID(),
    name: '',
    description: { type: 'doc', content: [{ type: 'paragraph' }] },
  }
}
