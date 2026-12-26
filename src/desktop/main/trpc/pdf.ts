import { z } from 'zod'
import { validatedDocumentSchema as documentSchema } from '../../../domain/resume/document'
import { previewPdf, exportPdf } from '../pdf'
import { t } from './context'

export default t.router({
  preview: t.procedure
    .input(
      z.strictObject({
        document: documentSchema,
        template: z.enum(['standard', 'classic', 'side']),
      }),
    )
    .mutation(({ input }) => previewPdf(input.document, input.template)),
  save: t.procedure
    .input(
      z
        .instanceof(Uint8Array)
        .refine((bytes) => new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-'),
    )
    .mutation(({ ctx, input }) => exportPdf(ctx.window, input)),
})
