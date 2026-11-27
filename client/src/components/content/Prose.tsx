/**
 * Plain text written by staff: a blank line starts a paragraph and a line starting "## " is a
 * heading. Rendered as text, never as HTML.
 */
export function Prose({ text }: { text: string }) {
  const blocks = text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);

  return (
    <div className="flex max-w-prose flex-col gap-4 type-body" dir="auto">
      {blocks.map((block, index) =>
        block.startsWith('## ') ? (
          <h2 key={index} className="type-subheading mt-2">
            {block.slice(3)}
          </h2>
        ) : (
          <p key={index} className="whitespace-pre-line">
            {block}
          </p>
        ),
      )}
    </div>
  );
}
