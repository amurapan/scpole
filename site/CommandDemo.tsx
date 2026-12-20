import { useEffect, useRef, useState, type ReactNode } from "react";
import { Mic, Send, Square } from "lucide-react";
import { parseCommands } from "../src/core/voice-commands";
import {
  audio,
  pause,
  seek,
  setVolume,
  togglePlay,
  usePlayer,
} from "../src/core/player";
import { samples, sampleFor } from "../src/core/sampler";

interface SpeechInput {
  lang: string;
  start(): void;
  abort(): void;
  onresult: (e: { results: { 0: { 0: { transcript: string } } } }) => void;
  onerror: () => void;
  onend: () => void;
}
type SpeechConstructor = new () => SpeechInput;
export function CommandDemo({
  select,
  apply,
  children,
}: {
  children?: ReactNode;
  select: (i: number) => Promise<void>;
  apply: (name: string) => void;
}) {
  const [value, write] = useState(""),
    [reply, tell] = useState(""),
    [listening, listen] = useState(false);
  const browser = window as Window & {
    SpeechRecognition?: SpeechConstructor;
    webkitSpeechRecognition?: SpeechConstructor;
  };
  const Speech = browser.SpeechRecognition || browser.webkitSpeechRecognition;
  const session = useRef<SpeechInput | null>(null);
  const latest = useRef(0);
  useEffect(
    () => () => {
      latest.current++;
      session.current?.abort();
      session.current = null;
    },
    [],
  );
  async function run(text: string) {
    const request = ++latest.current;
    write(text);
    tell("Выполняю команду…");
    try {
      const responses = [];
      for (const action of parseCommands(text)) {
        if (request !== latest.current) return;
        const s = usePlayer.getState();
        const sample = sampleFor(s.queue[s.index]?.id);
        const i = sample ? samples.indexOf(sample) : 0;
        const play = async () => {
          if (!sample) await select(i);
          else if (!s.playing) await togglePlay();
        };
        switch (action.kind) {
          case "search": {
            const needle = String(action.value).toLowerCase().trim();
            const id = samples.findIndex((x) =>
              [x.track.title, x.tags, x.track.genre, x.mood]
                .join(" ")
                .toLowerCase()
                .includes(needle),
            );
            if (id < 0)
              throw Error(
                "В демоколлекции такого трека нет. Попробуй «Включи Прибой».",
              );
            await select(id);
            responses.push(samples[id].track.title);
            break;
          }
          case "effect":
            apply(String(action.value));
            await play();
            responses.push(String(action.value));
            break;
          case "volume":
            setVolume(Number(action.value) / 100);
            responses.push("Громкость " + action.value + "%");
            break;
          case "previous":
          case "next": {
            const id =
              (i + (action.kind === "next" ? 1 : -1) + samples.length) %
              samples.length;
            await select(id);
            responses.push(samples[id].track.title);
            break;
          }
          case "play":
            await play();
            responses.push(samples[i].track.title);
            break;
          case "pause":
            pause();
            responses.push("На паузе");
            break;
          case "seek":
            await play();
            seek(Math.max(0, (audio?.currentTime || 0) + Number(action.value)));
            responses.push("Готово");
            break;
          default:
            throw Error("Эта команда доступна в полном плеере.");
        }
      }
      if (request === latest.current) tell(responses.join(" · "));
    } catch (err) {
      if (request === latest.current)
        tell(err instanceof Error ? err.message : "Попробуй другую команду");
    }
  }
  function microphone() {
    if (listening) {
      session.current?.abort();
      listen(false);
      return;
    }
    if (!Speech) return;
    const rec = new Speech();
    session.current = rec;
    rec.lang = "ru-RU";
    rec.onresult = (e) => {
      if (session.current === rec) void run(e.results[0][0].transcript);
    };
    rec.onerror = () =>
      tell("Не удалось разобрать речь. Можно написать команду.");
    rec.onend = () => listen(false);
    try {
      rec.start();
      listen(true);
    } catch {
      rec.onerror();
    }
  }
  return (
    <div className="command-demo two">
      <div>
        <h2>Команды</h2>
        <p>
          Напиши{Speech ? " или скажи" : ""} «Включи Клевер и замедли». Можно
          объединить несколько действий в одной фразе.
        </p>
        {children}
      </div>
      <div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(value);
          }}
        >
          <input
            aria-label="Команда для демо"
            placeholder="Поле, включи Прибой"
            value={value}
            maxLength={140}
            onChange={(e) => write(e.target.value)}
          />
          {Speech && (
            <button
              type="button"
              onClick={microphone}
              aria-label={listening ? "Остановить запись" : "Сказать команду"}
              aria-pressed={listening}
            >
              {listening ? <Square size={19} /> : <Mic size={21} />}
            </button>
          )}
          <button aria-label="Выполнить команду" disabled={!value.trim()}>
            <Send size={19} />
          </button>
        </form>
        <div className="chips">
          {["Включи Клевер", "Дальше", "Замедли", "Перемотай на 10 секунд"].map(
            (text) => (
              <button key={text} className="chip" onClick={() => run(text)}>
                {text}
              </button>
            ),
          )}
        </div>
        <p role="status">{listening ? "Слушаю…" : reply}</p>
        <small>
          {Speech
            ? "Микрофон включается по кнопке. Браузер может отправить речь своей службе распознавания."
            : "В этом браузере голосовые команды недоступны."}
        </small>
      </div>
    </div>
  );
}
