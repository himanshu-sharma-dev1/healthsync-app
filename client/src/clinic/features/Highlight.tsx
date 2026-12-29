// Slice the original text into React nodes. Search text is always literal.
export function Highlight({ text, query }: { text: string; query: string }) {
  const terms = query.trim();
  if (!terms) return <>{text}</>;
  const needle = terms.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (
    <>
      {text
        .split(new RegExp('(' + needle + ')', 'giu'))
        .map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}
    </>
  );
}
