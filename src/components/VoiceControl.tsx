import { useEffect, useRef, useState } from "react";
import { Mic, Square, Send } from "lucide-react";
import { executeCommand, parseCommands } from "../core/voice";
import { useSettings } from "../core/settings";
import { getLocale, tr } from "../core/i18n";
interface SpeechSession {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult:
    ((event: { results: { 0: { 0: { transcript: string } } } }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}
export function VoiceControl() {
  const [input, setInput] = useState(""),
    [reply, setReply] = useState(""),
    [error, setError] = useState(""),
    [listening, setListening] = useState(false),
    [busy, setBusy] = useState(false),
    [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const s = useSettings(),
    recognition = useRef<SpeechSession | null>(null),
    active = useRef(true),
    submitRef = useRef<(text: string) => Promise<void>>(async () => {});
  const Speech =
    (
      window as unknown as {
        SpeechRecognition?: new () => SpeechSession;
        webkitSpeechRecognition?: new () => SpeechSession;
      }
    ).SpeechRecognition ||
    (window as unknown as { webkitSpeechRecognition?: new () => SpeechSession })
      .webkitSpeechRecognition;
  useEffect(() => {
    active.current = true;
    const update = () => setVoices(window.speechSynthesis?.getVoices() || []);
    update();
    window.speechSynthesis?.addEventListener("voiceschanged", update);
    return () => {
      active.current = false;
      recognition.current?.abort();
      window.speechSynthesis?.cancel();
      window.speechSynthesis?.removeEventListener("voiceschanged", update);
    };
  }, []);
  async function submit(text = input) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const replies: string[] = [];
      for (const command of parseCommands(text))
        replies.push(await executeCommand(command));
      const result = replies.join(". ");
      if (!active.current) return;
      setReply(result);
      if (s.voiceReplies && "speechSynthesis" in window) {
        speechSynthesis.cancel();
        const message = new SpeechSynthesisUtterance(result);
        message.lang = getLocale();
        message.voice = voices.find((v) => v.voiceURI === s.voiceName) || null;
        speechSynthesis.speak(message);
      }
    } catch (e) {
      if (active.current) setError((e as Error).message);
    } finally {
      if (active.current) setBusy(false);
    }
  }
  submitRef.current = submit;
  function listen() {
    if (listening) {
      recognition.current?.abort();
      setListening(false);
      return;
    }
    if (!Speech) return;
    const session = new Speech();
    recognition.current = session;
    session.lang = getLocale() === "ru" ? "ru-RU" : getLocale();
    session.continuous = false;
    session.interimResults = false;
    session.onresult = (e) => {
      const text = e.results[0][0].transcript;
      setInput(text);
      void submitRef.current(text);
    };
    session.onerror = (e) => {
      setError(tr("Распознавание речи недоступно") + `: ${e.error}`);
      setListening(false);
    };
    session.onend = () => {
      if (active.current) setListening(false);
    };
    setError("");
    try {
      session.start();
      setListening(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "Space") {
        e.preventDefault();
        e.stopImmediatePropagation();
        listen();
      }
    };
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [listening, Speech]);
  return (
    <section className="studio-panel voice-panel">
      <h2>{tr("Скажи, что включить")}</h2>
      <p>{tr("Управляй музыкой голосом или напиши команду.")}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          {tr("Команда")}
          <input
            value={input}
            maxLength={300}
            onChange={(e) => setInput(e.target.value)}
            placeholder={tr("Поле, включи джаз")}
          />
        </label>
        <div className="button-row">
          <button className="primary-button" disabled={busy || !input.trim()}>
            <Send size={17} />
            {tr("Выполнить")}
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={!Speech || busy}
            aria-pressed={listening}
            onClick={listen}
          >
            {listening ? <Square size={17} /> : <Mic size={17} />}{" "}
            {listening ? tr("Остановить") : tr("Сказать")}
          </button>
        </div>
      </form>
      <p className="subtle">
        {Speech
          ? tr(
              "Распознавание предоставляет браузер; он может отправлять речь своему провайдеру. Микрофон включается только по нажатию.",
            )
          : tr(
              "Этот браузер не поддерживает распознавание речи. Команды доступны текстом.",
            )}
      </p>
      <div className="preset-buttons">
        {[
          "Пауза",
          "Дальше",
          "Громкость 50",
          "Таймер 30",
          "Замедли с ревербом",
        ].map((t) => (
          <button className="chip" key={t} onClick={() => setInput(t)}>
            {tr(t)}
          </button>
        ))}
      </div>
      <label>
        <input
          type="checkbox"
          checked={s.voiceReplies}
          onChange={(e) => s.set({ voiceReplies: e.target.checked })}
        />
        {tr("Озвучивать ответы")}
      </label>
      {s.voiceReplies && (
        <label className="field">
          {tr("Голос ответа")}
          <select
            value={s.voiceName}
            onChange={(e) => s.set({ voiceName: e.target.value })}
          >
            <option value="">{tr("Системный")}</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} · {v.lang}
              </option>
            ))}
          </select>
        </label>
      )}
      {reply && (
        <p role="status" className="voice-reply">
          {reply}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
