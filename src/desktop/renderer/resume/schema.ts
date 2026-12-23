import { z } from 'zod'
import { documentSchema } from '../../../domain/resume/document'

const section = documentSchema.shape.sections.element

export const resumeSchema = documentSchema.extend({
  name: z.string().trim().min(1, '이름을 입력해 주세요.'),
  email: z.email('올바른 이메일을 입력해 주세요.'),
  sections: z.array(
    section.extend({
      items: z.array(
        section.shape.items.element.extend({
          name: z.string().trim().min(1, '항목 이름을 입력해 주세요.'),
        }),
      ),
    }),
  ),
})

export type resumeSchema = z.infer<typeof resumeSchema>
