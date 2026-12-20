export interface ImportRow {
  artist: string;
  title: string;
  duration: number;
}
function fields(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let value = "",
    quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      result.push(value.trim());
      value = "";
    } else value += char;
  }
  if (quoted) throw Error("Незакрытые кавычки в CSV");
  result.push(value.trim());
  return result;
}
const artistHeader = /^(artist|artists|artist name|исполнитель|исполнители)$/i;
const titleHeader = /^(title|track|track name|название|трек)$/i;
export function parseTrackText(text: string): ImportRow[] {
  const rows: ImportRow[] = [];
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!lines.length) return rows;
  const first = lines[0];
  const delimiter = first.includes("\t")
    ? "\t"
    : first.includes(";")
      ? ";"
      : first.includes(",") && !/\s+[—–-]\s+/.test(first)
        ? ","
        : null;
  const header = delimiter ? fields(first, delimiter) : [];
  const artistColumn = header.findIndex((s) => artistHeader.test(s)),
    titleColumn = header.findIndex((s) => titleHeader.test(s));
  const hasHeader = artistColumn >= 0 && titleColumn >= 0;
  for (const line of lines.slice(hasHeader ? 1 : 0)) {
    const clean = line.replace(/^\d+[.)]\s*/, "");
    const parts = delimiter
      ? fields(clean, delimiter)
      : clean.split(/\s+[—–-]\s+|\t|;/);
    if (parts.length < 2)
      throw Error(`Укажи «Исполнитель — Название»: ${clean.slice(0, 60)}`);
    const artist = parts[hasHeader ? artistColumn : 0]?.trim() || "";
    const title = hasHeader
      ? parts[titleColumn]?.trim() || ""
      : delimiter
        ? parts[1].trim()
        : parts.slice(1).join(" — ").trim();
    if (!artist || !title)
      throw Error("У каждой строки должны быть исполнитель и название");
    rows.push({
      artist: artist.slice(0, 500),
      title: title.slice(0, 500),
      duration: 0,
    });
    if (rows.length > 5000) throw Error("Максимум 5000 строк за один импорт");
  }
  return rows;
}
