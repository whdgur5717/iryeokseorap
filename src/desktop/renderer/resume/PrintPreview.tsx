import { Button, HStack } from '@jongh/ui'
import { useMutation } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import controls from '../components/Controls.module.css'
import { trpc } from '../trpc'
import type { resumeSchema } from './schema'
import styles from './PrintPreview.module.css'

GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href
const templates = { standard: '기본', classic: '클래식', side: '사이드바' }
type Template = keyof typeof templates

export default function PrintPreview({
  resume,
  template,
  setTemplate,
}: {
  resume: resumeSchema
  template: Template
  setTemplate: (template: Template) => void
}) {
  const { mutate, data, error } = useMutation(trpc.pdf.preview.mutationOptions())
  const save = useMutation(trpc.pdf.save.mutationOptions())
  const pages = useRef<HTMLDivElement>(null)
  const [rendered, setRendered] = useState<Uint8Array | null>()
  useEffect(() => {
    mutate({ document: resume, template })
  }, [mutate, resume, template])

  useEffect(() => {
    if (!data || !pages.current) return
    const container = pages.current
    const task = getDocument({ data: data.slice() })
    let active = true
    async function draw() {
      const pdf = await task.promise
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i)
        if (!active) return
        const viewport = page.getViewport({ scale: 2 })
        const canvas = document.createElement('canvas')
        canvas.setAttribute('aria-label', i + '페이지')
        canvas.width = viewport.width
        canvas.height = viewport.height
        await page.render({ canvas, viewport }).promise
        if (!active) return
        container.append(canvas)
      }
      setRendered(data)
    }
    draw().catch(() => {
      if (active) setRendered(null)
    })
    return () => {
      active = false
      container.replaceChildren()
      task.destroy().catch(() => {})
    }
  }, [data])
  return (
    <div className={styles.page}>
      <HStack className={styles.toolbar} align="center" px="4" gap="2" wrap>
        <strong>템플릿</strong>
        {(['standard', 'classic', 'side'] as const).map((value) => (
          <Button
            key={value}
            data-template={value}
            size="sm"
            variant="outline"
            className={controls.tool}
            aria-pressed={template === value}
            onClick={() => {
              setTemplate(value)
              save.reset()
            }}
          >
            {templates[value]}
          </Button>
        ))}
        <Button
          id="save-pdf"
          size="sm"
          disabled={!data || data !== rendered || save.isPending}
          onClick={() => data && save.mutate(data)}
        >
          PDF 저장
        </Button>
      </HStack>
      {error || rendered === null || save.error ? (
        <p role="alert">{error?.message ?? save.error?.message ?? 'PDF를 표시하지 못했습니다.'}</p>
      ) : !data || data !== rendered ? (
        <p role="status">미리보기 생성 중…</p>
      ) : (
        save.data && <p role="status">PDF를 저장했습니다.</p>
      )}
      <div ref={pages} className={styles.pages} />
    </div>
  )
}
