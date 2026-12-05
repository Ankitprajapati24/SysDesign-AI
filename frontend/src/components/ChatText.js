// Renders assistant replies: paragraphs, "- " bullet lists, **bold** and `code`.
// Built as React elements (never raw HTML), so a reply can't inject markup.

function inline(text, keyBase) {
  const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    const key = `${keyBase}-${i}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={key} className="chat-code">{part.slice(1, -1)}</code>;
    return part;
  });
}

export default function ChatText({ text }) {
  const blocks = [];
  let list = null;
  String(text || '').split('\n').forEach((raw, i) => {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)$/);
    if (bullet) {
      if (!list) { list = []; blocks.push({ type: 'ul', items: list }); }
      list.push(bullet[1]);
      return;
    }
    list = null;
    if (line.trim()) blocks.push({ type: 'p', text: line, i });
  });
  return (
    <div className="chat-text">
      {blocks.map((b, i) => (b.type === 'ul'
        ? <ul key={i}>{b.items.map((item, j) => <li key={j}>{inline(item, `${i}-${j}`)}</li>)}</ul>
        : <p key={i}>{inline(b.text, i)}</p>))}
    </div>
  );
}
