/** Keep only **bold** spans. Strip tags and leftover markers. */
export function sanitizeDexaRichText(input: string): string {
  const stripped = input.replace(/<[^>]*>/g, "").replace(/\u0000/g, "");
  return stripped.replace(/\*\*/g, (match, offset, source) => {
    const before = source.slice(0, offset).split("**").length - 1;
    return before % 2 === 0 ? "**" : "**";
  });
}

export function dexaRichTextParts(input: string): Array<{ text: string; bold: boolean }> {
  const clean = sanitizeDexaRichText(input);
  const parts: Array<{ text: string; bold: boolean }> = [];
  const pattern = /\*\*(.+?)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(clean))) {
    if (match.index > last) parts.push({ text: clean.slice(last, match.index), bold: false });
    parts.push({ text: match[1], bold: true });
    last = match.index + match[0].length;
  }
  if (last < clean.length) parts.push({ text: clean.slice(last), bold: false });
  return parts.length ? parts : [{ text: clean, bold: false }];
}

export function extractBoldPhrases(input: string): string[] {
  return [...sanitizeDexaRichText(input).matchAll(/\*\*(.+?)\*\*/g)].map((match) => match[1]);
}
