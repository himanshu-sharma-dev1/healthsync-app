// Run the PDF reader only after the patient chooses a file. No PDF is uploaded
// and nothing extracted here becomes a signed clinical statement.
const maxLength = 8000;
const sizeError = 'Please paste an excerpt of up to 8,000 characters.';
const readError =
  'Unable to read this document. Paste its text or use an unlocked PDF with selectable text.';

async function readPdf(file: File) {
  const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  GlobalWorkerOptions.workerSrc = worker.default;
  const task = getDocument({ data: await file.arrayBuffer(), useWasm: false, disableFontFace: true });
  let body = '';
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 6)
      throw new Error('Choose a PDF with six pages or fewer. Paste an excerpt from longer files.');
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      for (const item of items) {
        if ('str' in item) body += item.str + (item.hasEOL ? '\n' : '');
        if (body.length > maxLength + 1) throw new Error(sizeError);
      }
      body += '\n';
      page.cleanup();
    }
    return body;
  } finally {
    await task.destroy();
  }
}

export async function readDocument(file: File) {
  if (file.size > 3 * 1024 * 1024)
    throw new Error('Choose a file under 3 MB. Paste an excerpt from larger files.');
  if (!/\.(pdf|txt|md)$/i.test(file.name)) throw new Error(readError);
  let text: string;
  try {
    text = (/\.pdf$/i.test(file.name) ? await readPdf(file) : await file.text())
      .replace(/\r\n?/g, '\n')
      .trim();
  } catch (error) {
    if (error instanceof Error && (error.message === sizeError || error.message.startsWith('Choose a PDF')))
      throw error;
    throw new Error(readError);
  }
  if (!text || text.includes('\0')) throw new Error(readError);
  if (text.length > maxLength) throw new Error(sizeError);
  return text;
}

// Only suggest the value of clearly labeled lines. Unlabeled, conflicting,
// impossible or shorthand dates stay blank for the patient to fill in.
export function suggestFields(body: string) {
  const lines = body.split('\n');
  const source = new Set<number>();
  const find = (pattern: RegExp) => {
    const hits = lines
      .map((line, i) => ({ value: line.trim().match(pattern)?.[1].trim(), i }))
      .filter((hit) => hit.value);
    if (hits.length !== 1 || hits[0].value!.length > 120) return '';
    source.add(hits[0].i);
    return hits[0].value!;
  };
  const title = find(/^(?:document title|title|subject|document)\s*:\s*(.+)$/i);
  const reference = find(
    /^(?:ref(?:erence|\.)?(?: (?:id|number|no\.?))?|visit reference|document id)\s*[:#]\s*(.+)$/i,
  );
  const raw = find(/^(?:date|date issued|issued on|document date|visit date)\s*:\s*(.+)$/i);
  const iso = raw.replace(/^(\d{2})[/-](\d{2})[/-](\d{4})$/, '$3-$2-$1');
  const documentDate =
    /^\d{4}-\d{2}-\d{2}$/.test(iso) &&
    Number.isFinite(Date.parse(iso)) &&
    new Date(iso).toISOString().slice(0, 10) === iso
      ? iso
      : '';
  return { title, reference, documentDate, source, lines };
}
