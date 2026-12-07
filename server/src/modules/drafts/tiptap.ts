/**
 * Draft text as a Tiptap document, and from there as a Word file. The editor and the export both
 * understand only the node types the shared schema allows, so nothing else can be stored.
 */
import type { TiptapDoc, TiptapNode } from '@casebridge/shared';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Header,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';

export interface DraftSection {
  heading: string;
  paragraphs: string[];
}

const text = (value: string): TiptapNode[] => (value ? [{ type: 'text', text: value }] : []);

/** One paragraph's lines, with a hard break between them. */
function lines(value: string): TiptapNode[] {
  return value
    .split('\n')
    .flatMap((line, index): TiptapNode[] => [
      ...(index > 0 ? [{ type: 'hardBreak' } as const] : []),
      ...text(line),
    ]);
}

/** The AI service's sections as an editable document. The first heading names the document. */
export function sectionsToDoc(sections: DraftSection[]): TiptapDoc {
  return {
    type: 'doc',
    content: sections.flatMap((section, index): TiptapNode[] => [
      { type: 'heading', attrs: { level: index === 0 ? 1 : 2 }, content: text(section.heading) },
      ...section.paragraphs.map((paragraph): TiptapNode => ({
        type: 'paragraph',
        content: lines(paragraph),
      })),
    ]),
  };
}

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
] as const;

function runs(nodes: TiptapNode[] | undefined): TextRun[] {
  return (nodes ?? []).flatMap((node) => {
    if (node.type === 'hardBreak') return [new TextRun({ break: 1 })];
    if (node.type !== 'text' || !node.text) return [];
    const has = (name: string) => node.marks?.some((mark) => mark.type === name) ?? false;
    return [
      new TextRun({
        text: node.text,
        bold: has('bold'),
        italics: has('italic'),
        strike: has('strike'),
        ...(has('underline') && { underline: {} }),
      }),
    ];
  });
}

interface Context {
  indent: number;
  bullet?: boolean;
  number?: number;
}

function blocks(nodes: TiptapNode[] | undefined, context: Context): Paragraph[] {
  return (nodes ?? []).flatMap((node, index): Paragraph[] => {
    switch (node.type) {
      case 'heading':
        return [
          new Paragraph({
            heading: HEADINGS[(node.attrs?.level ?? 1) - 1] ?? HeadingLevel.HEADING_2,
            children: runs(node.content),
          }),
        ];
      case 'paragraph': {
        const prefix = context.number ? [new TextRun({ text: `${context.number}. ` })] : [];
        return [
          new Paragraph({
            children: [...prefix, ...runs(node.content)],
            indent: context.indent ? { left: context.indent } : undefined,
            ...(context.bullet && { bullet: { level: 0 } }),
          }),
        ];
      }
      case 'bulletList':
        return blocks(node.content, { indent: context.indent + 360, bullet: true });
      case 'orderedList': {
        const start = node.attrs?.start ?? 1;
        return (node.content ?? []).flatMap((item, position) =>
          blocks(item.content, { indent: context.indent + 360, number: start + position }),
        );
      }
      case 'listItem':
        return blocks(node.content, context);
      case 'blockquote':
        return blocks(node.content, { indent: context.indent + 720 });
      case 'horizontalRule':
        return [
          new Paragraph({
            border: { bottom: { style: BorderStyle.SINGLE, size: 6, space: 1, color: '999999' } },
          }),
        ];
      default:
        // Text outside a paragraph, or an item the schema allows only inside another.
        return index >= 0 && node.type === 'text'
          ? [new Paragraph({ children: runs([node]) })]
          : [];
    }
  });
}

/** A Word file for the draft. Until a Lawyer approves it, every page says so in the header. */
export async function docToDocx(
  doc: TiptapDoc,
  options: { title: string; approved: boolean },
): Promise<Buffer> {
  const file = new Document({
    title: options.title,
    sections: [
      {
        headers: options.approved
          ? {}
          : {
              default: new Header({
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [new TextRun({ text: 'Draft, needs lawyer review', bold: true })],
                  }),
                ],
              }),
            },
        children: blocks(doc.content, { indent: 0 }),
      },
    ],
  });
  return Packer.toBuffer(file);
}
