import type { TiptapDoc } from '@casebridge/shared';
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

/** Only what the API stores and the Word export draws. */
const EXTENSIONS = [StarterKit.configure({ code: false, codeBlock: false, link: false })];

function Toolbar({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      heading: current.isActive('heading', { level: 2 }),
      bullets: current.isActive('bulletList'),
      numbers: current.isActive('orderedList'),
    }),
  });
  const buttons = [
    ['bold', () => editor.chain().focus().toggleBold().run()],
    ['italic', () => editor.chain().focus().toggleItalic().run()],
    ['heading', () => editor.chain().focus().toggleHeading({ level: 2 }).run()],
    ['bullets', () => editor.chain().focus().toggleBulletList().run()],
    ['numbers', () => editor.chain().focus().toggleOrderedList().run()],
  ] as const;

  return (
    <div
      role="toolbar"
      aria-label={t('drafts.toolbar')}
      className="flex flex-wrap gap-1 border-b p-2"
    >
      {buttons.map(([name, run]) => (
        <Button
          key={name}
          type="button"
          size="sm"
          variant={active[name] ? 'secondary' : 'ghost'}
          aria-pressed={active[name]}
          onClick={run}
        >
          {t(`drafts.${name}`)}
        </Button>
      ))}
    </div>
  );
}

/** The editor reports each change as a document; the page decides when to save it. */
export function DraftEditor({
  content,
  editable,
  onChange,
}: {
  content: TiptapDoc;
  editable: boolean;
  onChange: (content: TiptapDoc) => void;
}) {
  const { t } = useTranslation();
  const editor = useEditor({
    extensions: EXTENSIONS,
    content,
    editable,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': t('drafts.body'),
        dir: 'auto',
        class:
          'flex min-h-96 flex-col gap-3 p-4 focus-visible:outline-2 focus-visible:outline-ring [&_h1]:type-heading [&_h2]:type-subheading [&_ol]:list-decimal [&_ol]:ps-6 [&_ul]:list-disc [&_ul]:ps-6',
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.getJSON() as TiptapDoc),
  });

  return (
    <div className="rounded-xl border bg-card">
      {editable && <Toolbar editor={editor} />}
      <EditorContent editor={editor} />
    </div>
  );
}
