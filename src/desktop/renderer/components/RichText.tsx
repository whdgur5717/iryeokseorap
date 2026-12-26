import { HStack } from '@jongh/ui'
import { Bold, Italic, List, ListOrdered } from 'lucide-react'
import { EditorContent, useEditor, useEditorState, type JSONContent } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import IconButton from './IconButton'
import styles from './RichText.module.css'

const richTextExtensions = [
  StarterKit.configure({
    heading: false,
    blockquote: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    link: false,
  }),
]

export function preview(value: string | JSONContent): string {
  if (typeof value === 'string') return value
  return value.text ?? value.content?.map(preview).join(value.type === 'paragraph' ? '' : ' ') ?? ''
}

export default function RichText({
  label,
  heading,
  placeholder,
  value,
  onChange,
  onBlur,
}: {
  label: string
  heading?: string
  placeholder?: string
  value: string | JSONContent
  onBlur?: () => void
  onChange?: (content: JSONContent) => void
}) {
  const editor = useEditor({
    editable: !!onChange,
    extensions: richTextExtensions,
    onBlur,
    content:
      typeof value === 'string'
        ? {
            type: 'doc',
            content: value.split('\n').map((text) => ({
              type: 'paragraph',
              content: text ? [{ type: 'text', text }] : [],
            })),
          }
        : value,
    editorProps: {
      attributes: {
        class: onChange ? styles.editor : styles.print,
        'aria-label': label,
        'aria-multiline': 'true',
        'data-placeholder': placeholder ?? '',
      },
    },
    onUpdate: ({ editor }) => onChange?.(editor.getJSON()),
  })
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      bulletList: editor.isActive('bulletList'),
      orderedList: editor.isActive('orderedList'),
    }),
  })
  if (!onChange) return <EditorContent editor={editor} />
  const toolbar = (
    <HStack gap="1" p="1" onMouseDown={(event) => event.preventDefault()}>
      <IconButton
        icon={Bold}
        aria-label="굵게"
        aria-pressed={active.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      />
      <IconButton
        icon={Italic}
        aria-label="기울임"
        aria-pressed={active.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      />
      <IconButton
        icon={List}
        aria-label="글머리 기호 목록"
        aria-pressed={active.bulletList}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      />
      <IconButton
        icon={ListOrdered}
        aria-label="번호 목록"
        aria-pressed={active.orderedList}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      />
    </HStack>
  )
  if (heading)
    return (
      <div className={styles.field}>
        <div className={styles.heading}>
          <span>{heading}</span>
          <div role="group" aria-label={heading + ' 서식'}>
            {toolbar}
          </div>
        </div>
        <EditorContent editor={editor} />
      </div>
    )
  return (
    <>
      <EditorContent editor={editor} />
      <BubbleMenu
        editor={editor}
        className={styles.formatMenu}
        updateDelay={50}
        options={{ placement: 'top', offset: 8 }}
        aria-label="텍스트 서식"
      >
        {toolbar}
      </BubbleMenu>
    </>
  )
}
