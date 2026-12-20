import { useState } from "react";
import { ArrowUp, ArrowDown, GripVertical } from "lucide-react";
import { useSettings } from "../core/settings";
import { tr } from "../core/i18n";
export const playerButtons = [
  ["shuffle", "Перемешивание"],
  ["previous", "Предыдущий трек"],
  ["play", "Воспроизвести / пауза"],
  ["next", "Следующий трек"],
  ["repeat", "Повтор"],
] as const;
export function playerOrder(saved: string[] = []) {
  return [...new Set([...saved, ...playerButtons.map(([id]) => id)])].filter(
    (id) => playerButtons.some(([key]) => key === id),
  );
}
export function PlayerLayout() {
  const s = useSettings(),
    order = playerOrder(s.playerOrder);
  const [dragged, setDragged] = useState<string | null>(null);
  function move(id: string, to: number) {
    const from = order.indexOf(id);
    if (from < 0 || to < 0 || to >= order.length) return;
    const next = [...order];
    next.splice(from, 1);
    next.splice(to, 0, id);
    s.set({ playerOrder: next });
  }
  return (
    <details className="player-layout">
      <summary>{tr("Кнопки плеера")}</summary>
      <p className="subtle">
        {tr(
          "Перетаскивай кнопки или меняй порядок стрелками. Порядок сохраняется на этом устройстве.",
        )}
      </p>
      <ol>
        {order.map((id, index) => (
          <li
            key={id}
            draggable
            onDragStart={(e) => {
              setDragged(id);
              e.dataTransfer.setData("text/plain", id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragEnd={() => setDragged(null)}
            onDragOver={(e) => {
              if (dragged) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragged) move(dragged, index);
              setDragged(null);
            }}
          >
            <GripVertical aria-hidden="true" size={18} />
            <span>{tr(playerButtons.find(([key]) => key === id)![1])}</span>
            <button
              aria-label={tr("Выше: {0}", {
                "0": tr(playerButtons.find(([key]) => key === id)![1]),
              })}
              disabled={index === 0}
              onClick={() => move(id, index - 1)}
            >
              <ArrowUp size={18} />
            </button>
            <button
              aria-label={tr("Ниже: {0}", {
                "0": tr(playerButtons.find(([key]) => key === id)![1]),
              })}
              disabled={index === order.length - 1}
              onClick={() => move(id, index + 1)}
            >
              <ArrowDown size={18} />
            </button>
          </li>
        ))}
      </ol>
      <button
        onClick={() => s.set({ playerOrder: playerButtons.map(([id]) => id) })}
      >
        {tr("Сбросить порядок")}
      </button>
    </details>
  );
}
