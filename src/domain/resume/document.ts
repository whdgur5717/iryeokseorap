import { z } from 'zod'

const paragraph = z.strictObject({
  type: z.literal('paragraph'),
  content: z
    .array(
      z.union([
        z.strictObject({
          type: z.literal('text'),
          text: z.string().min(1),
          marks: z
            .array(z.strictObject({ type: z.enum(['bold', 'italic', 'strike', 'underline']) }))
            .optional(),
        }),
        z.strictObject({ type: z.literal('hardBreak') }),
      ]),
    )
    .optional(),
})

type Block =
  | z.infer<typeof paragraph>
  | {
      type: 'bulletList' | 'orderedList'
      attrs?: { start?: number; type?: string | null }
      content: { type: 'listItem'; content: Block[] }[]
    }
const block: z.ZodType<Block, Block> = z.lazy(() =>
  z.union([
    paragraph,
    z.strictObject({
      type: z.enum(['bulletList', 'orderedList']),
      attrs: z
        .strictObject({
          start: z.number().int().optional(),
          type: z.string().nullable().optional(),
        })
        .optional(),
      content: z
        .array(
          z.strictObject({
            type: z.literal('listItem'),
            content: z
              .array(block)
              .min(1)
              .refine((items) => items[0]?.type === 'paragraph'),
          }),
        )
        .min(1),
    }),
  ]),
)
const richTextSchema = z.strictObject({ type: z.literal('doc'), content: z.array(block).min(1) })

export const documentSchema = z.strictObject({
  name: z.string(),
  email: z.string(),
  introduction: richTextSchema,
  sections: z.array(
    z.strictObject({
      sectionId: z.uuid(),
      type: z.enum(['experience', 'project']),
      items: z.array(
        z.strictObject({
          itemId: z.uuid(),
          name: z.string(),
          description: richTextSchema,
        }),
      ),
    }),
  ),
})

export const validatedDocumentSchema = documentSchema.refine((document) => {
  const ids = document.sections.flatMap((section) => [
    section.sectionId,
    ...section.items.map((item) => item.itemId),
  ])
  return new Set(ids).size === ids.length
}, '섹션과 항목의 ID가 중복되었습니다.')

export type documentSchema = z.infer<typeof documentSchema>
