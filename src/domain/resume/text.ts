interface TextNode {
  type?: string
  text?: string
  content?: TextNode[]
  marks?: { type: string }[]
  attrs?: { start?: number }
}

export default function text(node: string | TextNode): string {
  if (typeof node === 'string') return node
  if (node.type === 'hardBreak') return '\n'
  if (node.type === 'text') {
    return (node.marks ?? []).reduce((value, mark) => {
      switch (mark.type) {
        case 'bold':
          return '**' + value + '**'
        case 'italic':
          return '*' + value + '*'
        case 'strike':
          return '~~' + value + '~~'
        case 'underline':
          return '<u>' + value + '</u>'
        default:
          return value
      }
    }, node.text ?? '')
  }
  if (node.type === 'bulletList' || node.type === 'orderedList') {
    return (
      node.content
        ?.map(
          (item, i) =>
            (node.type === 'bulletList' ? '• ' : String((node.attrs?.start ?? 1) + i) + '. ') +
            text(item).replaceAll('\n', '\n  '),
        )
        .join('\n') ?? ''
    )
  }
  return node.content?.map(text).join(node.type === 'paragraph' ? '' : '\n') ?? ''
}
