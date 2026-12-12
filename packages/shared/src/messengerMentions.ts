export const normalizeName = (name: string) => name.normalize("NFKC").toLowerCase();
export const everyoneAliases = ["everyone", "all", "全体成员", "所有人"] as const;
const everyone = new Set<string>(everyoneAliases);
export const isReserved = (name: string) => everyone.has(normalizeName(name));

// Mask code without repeated searches for a closing fence in a long pasted document.
function withoutCode(line: string) {
  if (!line.includes("`")) return line;
  let result = "";
  let cursor = 0;
  let width = 0;
  for (const mark of line.matchAll(/`+/g)) {
    if (width === 0) {
      result += line.slice(cursor, mark.index) + " ";
      width = mark[0].length;
    } else if (mark[0].length === width) {
      cursor = mark.index + width;
      width = 0;
    }
  }
  return width ? result : result + line.slice(cursor);
}

/** Read addressing in prose only. A pasted transcript or a path is not a delivery instruction. */
export function addresses(text: string) {
  const result = new Set<string>();
  let fence = "";
  for (let line of text.split(/\r?\n/)) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = "";
      continue;
    }
    if (fence || /^\s*(?:>|-{3,}\s*$)/.test(line)) continue;
    line = withoutCode(line)
      .replace(/“[^“”]*”|"[^"]*"|「[^「」]*」|『[^『』]*』/g, " ")
      .replace(/\[[^[\]]*\]\([^()]*\)/g, " ")
      .replace(/(?:\b[a-z]{1,24}:\/\/|[A-Z]:[\\/]|\.{1,2}\/|\/)\S+/gi, " ");
    for (const found of line.matchAll(/(?:^|[\s,，。!！?？;；:(：（、])[@＠]([\p{L}\p{N}_-]+)/gu)) {
      result.add(normalizeName(found[1]!));
    }
  }
  return [...result];
}
