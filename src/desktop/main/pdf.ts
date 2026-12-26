/// <reference types="vite/client" />
import { BrowserWindow, dialog } from 'electron'
import { writeFile } from 'node:fs/promises'
import Handlebars from 'handlebars'
import type { documentSchema } from '../../domain/resume/document'
import template from './template.hbs?raw'

const render = Handlebars.compile(template)
const marks = { bold: 'strong', italic: 'em', strike: 's', underline: 'u' }

function html(block: documentSchema['introduction']['content'][number]): string {
  if (block.type === 'paragraph') {
    return (
      '<p>' +
      (block.content ?? [])
        .map((inline) => {
          if (inline.type === 'hardBreak') return '<br>'
          return (inline.marks ?? []).reduce(
            (text, mark) => `<${marks[mark.type]}>${text}</${marks[mark.type]}>`,
            Handlebars.escapeExpression(inline.text),
          )
        })
        .join('') +
      '</p>'
    )
  }
  const list = block.content
    .map((item) => '<li>' + item.content.map(html).join('') + '</li>')
    .join('')
  return block.type === 'orderedList'
    ? `<ol start="${block.attrs?.start ?? 1}">${list}</ol>`
    : '<ul>' + list + '</ul>'
}

export async function previewPdf(document: documentSchema, template: string) {
  const page = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      javascript: false,
    },
  })
  try {
    const source = render({
      template,
      name: document.name,
      email: document.email,
      introduction: document.introduction.content.some((item) => item.content?.length)
        ? document.introduction.content.map(html).join('')
        : '',
      sections: document.sections.map((section) => ({
        label: section.type === 'experience' ? '경력' : '프로젝트',
        items: section.items.map((item) => ({
          name: item.name,
          description: item.description.content.map(html).join(''),
        })),
      })),
    })
    await page.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(source))
    return new Uint8Array(
      await page.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        pageSize: 'A4',
      }),
    )
  } finally {
    page.destroy()
  }
}

export async function exportPdf(window: BrowserWindow, bytes: Uint8Array) {
  const selection = await dialog.showSaveDialog(window, {
    title: '이력서 PDF 저장',
    defaultPath: '이력서.pdf',
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  })
  if (!selection.filePath || selection.canceled) return false
  await writeFile(selection.filePath, bytes)
  return true
}
