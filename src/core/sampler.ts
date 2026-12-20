import wave from "../assets/field/wave.json";
import type { Track } from "./model";

const records = [
  [
    "За горизонт",
    "Downtempo",
    "На закате",
    "закат дорога чилл вечер закатный спокойствие indie chill",
    "Солнце упало за холм|День проплывает сквозь пальцы|Птицы летят за окном|Нам бы за ними сорваться|Выше качается свет|Тише становится город|Там за чертой облаков|Мы выбираем простор",
  ],
  [
    "Прибой",
    "Ambient",
    "Выдохнуть",
    "море вода сон расслабиться отдых релакс волны ambient",
    "Пена ложится на камни|Ветер уносит песок|Море считает шагами|Сколько осталось дорог|Слышишь далёкие скалы|Снова поют в тишине|Всё что от шума осталось|Тает в холодной волне",
  ],
  [
    "Выше пульс",
    "House",
    "Энергично",
    "танцы тренировка энергично спорт бег фитнес танцевать gym house",
    "Свет бежит по проводам|Искры падают на крыши|Этот город отдан нам|Сделай на деленье выше|Улицы ведут на звук|Бьётся воздух за спиной|Видишь этот красный круг|Он вращается со мной",
  ],
  [
    "Клевер",
    "Lo-fi",
    "В фокусе",
    "работа учеба сосредоточиться фокус утро lofi lo-fi",
    "Свет на столе до полудня|Клевер растёт на окне|Где-то гудят переулки|Мысли плывут налегке|Лист за листом по порядку|Ветер читает тетрадь|Можно поставить запятую|Можно сначала начать",
  ],
  [
    "Сирень",
    "Dream pop",
    "Помечтать",
    "спать сон ночь грусть грустно мечты любовь романтика dream поп",
    "Небо цвета сирени|Лёд на ладонях гор|Гаснут длинные тени|Слышишь ночной простор|Спрячь луну в кармане|Пусть она подождёт|Утро в белом тумане|Тихо нас найдёт",
  ],
  [
    "Последний рейс",
    "Breakbeat",
    "В дорогу",
    "машина путешествие город ночь авто скорость дорога драйв бас breakbeat",
    "Фары в зеркалах|Восемь полос света|В окнах поезда|Затерялось лето|На краю земли|Выйдем на минутку|И разделим там|Тишину на сутки",
  ],
];
export const samples = records.map(([title, genre, mood, tags, poem], i) => {
  const { duration, bars } = wave[i];
  const lines = poem.split("|");
  const stamp = (n: number) => "00:" + n.toFixed(2).padStart(5, "0");
  const lyrics = lines
    .map((line, j) => {
      const words = line.split(" ");
      return (
        "[" +
        stamp((j * duration) / lines.length) +
        "]" +
        words
          .map(
            (word, w) =>
              "<" +
              stamp(((j + w / words.length) * duration) / lines.length) +
              ">" +
              word,
          )
          .join(" ")
      );
    })
    .join("\n");
  const track: Track = {
    id: "pole_take_" + i,
    title,
    genre,
    duration,
    artist: "Поле",
    album: "Поле • 01",
    source: "local",
    lyrics: { text: lyrics, offset: 0, source: "Поле" },
    liked: false,
    deleted: false,
    addedAt: 0,
    updatedAt: 0,
  };
  return {
    track,
    mood,
    tags,
    lines,
    bars,
    cover: new URL(`../assets/field/art-${i}.webp`, import.meta.url).href,
    audio: new URL(`../assets/field/take-${i}.mp3`, import.meta.url).href,
  };
});
export const demoTracks = samples.map((s) => s.track);
export const sampleFor = (id?: string) =>
  samples.find((s) => s.track.id === id);
