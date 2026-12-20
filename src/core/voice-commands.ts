export type Command = {
  kind:
    | "pause"
    | "play"
    | "next"
    | "previous"
    | "like"
    | "superlike"
    | "volume"
    | "sleep"
    | "seek"
    | "effect"
    | "search";
  value?: string | number;
};
export function parseCommand(text: string): Command {
  const t = text
    .toLowerCase()
    .replace(/^(поле|pole)[,\s]+/, "")
    .trim();
  const n = Number(t.match(/-?\d+(?:[.,]\d+)?/)?.[0]?.replace(",", "."));
  if (/^(пауза|стоп|pause|stop)$/.test(t)) return { kind: "pause" };
  if (/^(играй|продолжи|продолжить|play|resume)$/.test(t))
    return { kind: "play" };
  if (/^(дальше|следующий|next)/.test(t)) return { kind: "next" };
  if (/^(назад|предыдущий|previous)/.test(t)) return { kind: "previous" };
  if (/суперлайк|superlike/.test(t)) return { kind: "superlike" };
  if (/^(лайк|нравится|like)$/.test(t)) return { kind: "like" };
  if (/громкость|volume/.test(t) && Number.isFinite(n))
    return { kind: "volume", value: Math.max(0, Math.min(100, n)) };
  if (/таймер|выключи.*через|sleep/.test(t) && Number.isFinite(n))
    return { kind: "sleep", value: Math.max(0, Math.min(1440, n)) };
  if (/перемот|seek/.test(t) && Number.isFinite(n))
    return {
      kind: "seek",
      value:
        n * (/минут|minute/.test(t) ? 60 : 1) * (/назад|back/.test(t) ? -1 : 1),
    };
  if (/8d|8д/.test(t)) return { kind: "effect", value: "8D" };
  if (/замедл|slowed/.test(t))
    return { kind: "effect", value: "Замедленно + реверб" };
  if (/ускор|nightcore/.test(t)) return { kind: "effect", value: "Ускоренно" };
  if (/без эффект|эффекты выкл|effects off/.test(t))
    return { kind: "effect", value: "Выкл" };
  if (/^(включи|найди|play|find)\s+/.test(t))
    return {
      kind: "search",
      value: text
        .replace(/^(поле|pole)[,\s]+/i, "")
        .replace(/^(включи|найди|play|find)\s+/i, "")
        .trim(),
    };
  throw Error(
    "Команда не распознана. Например: «включи джаз», «громкость 50», «таймер 30».",
  );
}
export function parseCommands(text: string): Command[] {
  return text
    .split(
      /(?:,\s*|\s+и\s+|\s+and\s+)(?=(?:включи|пауза|продолжи|дальше|лайк|громкость|таймер|выключи|замедли|ускорь|play|pause|volume|sleep)(?=\s|$))/i,
    )
    .map(parseCommand);
}
