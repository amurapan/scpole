import { samples } from "../core/sampler";
import { tr } from "../core/i18n";
import {
  ArrowUpRight,
  Disc3,
  Radio,
  Waves,
  Headphones,
  Guitar,
  Piano,
  Mic2,
  Sparkles,
} from "lucide-react";
export function Discovery({ onSearch }: { onSearch: (query: string) => void }) {
  const genres = [
    { name: tr("Поп"), query: "pop music", color: "#9e3760", icon: Sparkles },
    {
      name: tr("Хип-хоп"),
      query: "hip hop music",
      color: "#95532d",
      icon: Mic2,
    },
    {
      name: tr("Электроника"),
      query: "electronic music",
      color: "#5340a5",
      icon: Waves,
    },
    {
      name: tr("Рок"),
      query: "alternative rock music",
      color: "#a03b35",
      icon: Guitar,
    },
    {
      name: tr("Джаз"),
      query: "jazz music live",
      color: "#32696f",
      icon: Piano,
    },
    { name: tr("Инди"), query: "indie music", color: "#586d32", icon: Radio },
    {
      name: tr("Эмбиент"),
      query: "ambient music",
      color: "#415b97",
      icon: Headphones,
    },
    {
      name: tr("Классика"),
      query: "classical music",
      color: "#78533e",
      icon: Disc3,
    },
  ];
  const mixes = [
    {
      title: tr("Спокойный фокус"),
      subtitle: tr("Меньше шума, больше музыки"),
      query: "lofi instrumental focus mix",
      art: "focus",
    },
    {
      title: tr("Поздний вечер"),
      subtitle: tr("Тёплый джаз и мягкие ритмы"),
      query: "late night jazz soul mix",
      art: "night",
    },
    {
      title: tr("Новая энергия"),
      subtitle: tr("Движение в твоём темпе"),
      query: "energetic dance house mix",
      art: "energy",
    },
  ];
  return (
    <div className="discovery">
      <div className="section-heading">
        <div>
          <h2>{tr("Найди своё звучание")}</h2>
          <p>{tr("Жанры и настроения \u2014 в выбранном источнике.")}</p>
        </div>
      </div>
      <div className="genre-grid">
        {genres.map(({ name, query, color, icon: Icon }, i) => (
          <button
            key={query}
            style={{
              backgroundColor: color,
              backgroundImage:
                i < 6
                  ? `linear-gradient(110deg,#090d0ec7,#10141638),url("${samples[[4, 5, 1, 2, 0, 3][i]].cover}")`
                  : undefined,
            }}
            onClick={() => onSearch(query)}
          >
            <span>{name}</span>
            <Icon aria-hidden="true" />
            <ArrowUpRight className="genre-arrow" size={18} />
          </button>
        ))}
      </div>
      <div className="section-heading">
        <div>
          <h2>{tr("Подборки для тебя")}</h2>
          <p>{tr("Отправные точки для поиска новых треков и миксов.")}</p>
        </div>
      </div>
      <div className="discovery-mixes">
        {mixes.map((mix) => (
          <button key={mix.art} onClick={() => onSearch(mix.query)}>
            <div className={`mix-art mix-${mix.art}`}>
              <Disc3 aria-hidden="true" />
              <ArrowUpRight size={24} />
            </div>
            <strong>{mix.title}</strong>
            <small>{mix.subtitle}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
