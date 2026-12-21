const FILE_BOUNDARY = /^(?=## File: |[ \t]*<file path=")/m;
const CHARS_PER_TOKEN = 4;

export const estimateTokens = (text: string): number => Math.ceil(text.length / CHARS_PER_TOKEN);

const splitLongLine = (line: string, maxTokens: number): readonly string[] => {
  const size = maxTokens * CHARS_PER_TOKEN;
  return Array.from({ length: Math.ceil(line.length / size) }, (_, i) => line.slice(i * size, (i + 1) * size));
};

const MARKDOWN_FILE_HEAD = /^## File: ([^\r\n]+)\r?\n(`{3,})\r?\n/;
const XML_FILE_HEAD = /^[ \t]*<file path="([^"]+)">\r?\n/;
const MIN_BODY_TOKENS = 50;

const splitByLines = (segment: string, maxTokens: number): readonly string[] =>
  segment.split(/(?<=\n)/).flatMap(line => estimateTokens(line) > maxTokens ? splitLongLine(line, maxTokens) : [line]);

type FileHead = Readonly<{ first: string; continued: string; closing: string; body: string }>;

const parseFileHead = (segment: string): FileHead | undefined => {
  const markdown = MARKDOWN_FILE_HEAD.exec(segment);
  if (markdown) {
    const [head, path, fence] = markdown;
    return { first: head, continued: `## File: ${path} (continued)\n${fence}\n`, closing: `${fence}\n`, body: segment.slice(head.length) };
  }
  const xml = XML_FILE_HEAD.exec(segment);
  if (!xml) return undefined;
  return { first: xml[0], continued: `<!-- continued: ${xml[1]} -->\n`, closing: '', body: segment.slice(xml[0].length) };
};

const splitOversizedFile = (segment: string, maxTokens: number): readonly string[] => {
  const head = parseFileHead(segment);
  if (!head) return splitByLines(segment, maxTokens);
  const overhead = estimateTokens(head.first + head.continued + head.closing);
  const bodyBudget = Math.max(MIN_BODY_TOKENS, maxTokens - overhead);
  const pieces = pack(splitByLines(head.body, bodyBudget), bodyBudget);
  const last = pieces.length - 1;
  return pieces.map((piece, index) => {
    const opening = index === 0 ? head.first : head.continued;
    return `${opening}${piece}${index < last ? head.closing : ''}`;
  });
};

function pack(pieces: readonly string[], maxTokens: number): readonly string[] {
  const parts: string[] = [];
  let current = '';
  for (const piece of pieces) {
    if (current && estimateTokens(current + piece) > maxTokens) {
      parts.push(current);
      current = piece;
    } else {
      current += piece;
    }
  }
  return current ? [...parts, current] : parts;
}

export const splitOutput = (text: string, maxTokens: number): readonly string[] => {
  if (!text) return [];
  if (!Number.isFinite(maxTokens) || maxTokens <= 0 || estimateTokens(text) <= maxTokens) return [text];
  const pieces = text.split(FILE_BOUNDARY)
    .flatMap(segment => estimateTokens(segment) > maxTokens ? splitOversizedFile(segment, maxTokens) : [segment]);
  return pack(pieces, maxTokens);
};

export const composeHandoff = (request: string, body: string): string => {
  const trimmed = request.trim();
  return trimmed ? `${trimmed}\n\n---\n\n${body}` : body;
};

const partHeader = (index: number, total: number): string =>
  `[Part ${index + 1}/${total}]`;

const partFooter = (index: number, total: number): string => index + 1 < total
  ? `[End of part ${index + 1}/${total}. More parts follow. Do not answer yet; reply only "OK".]`
  : `[All ${total} parts sent. Answer using everything above.]`;

export const buildHandoffParts = (request: string, output: string, maxTokens: number): readonly string[] => {
  const parts = splitOutput(output, maxTokens);
  if (parts.length <= 1) return parts.length ? [composeHandoff(request, parts[0])] : [];
  return parts.map((part, index) => {
    const body = `${partHeader(index, parts.length)}\n${part.trimEnd()}\n\n${partFooter(index, parts.length)}`;
    return index === 0 ? composeHandoff(request, body) : body;
  });
};
