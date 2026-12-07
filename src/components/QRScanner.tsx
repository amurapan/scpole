import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Modal } from "./common";
import { tr, localizeError } from "../core/i18n";
export function QRScanner({
  onResult,
  onClose,
}: {
  onResult: (value: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    result = useRef(onResult);
  result.current = onResult;
  const [error, setError] = useState("");
  useEffect(() => {
    let closed = false,
      stream: MediaStream | undefined,
      timer: ReturnType<typeof setInterval> | undefined;
    async function open() {
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw Error(tr("Камера недоступна. Используй фотографию QR-кода."));
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
          },
          audio: false,
        });
        if (closed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        const c = document.createElement("canvas"),
          ctx = c.getContext("2d", { willReadFrequently: true })!;
        timer = setInterval(() => {
          if (!v.videoWidth || closed) return;
          const scale = Math.min(1, 800 / v.videoWidth);
          c.width = v.videoWidth * scale;
          c.height = v.videoHeight * scale;
          ctx.drawImage(v, 0, 0, c.width, c.height);
          const p = ctx.getImageData(0, 0, c.width, c.height),
            code = jsQR(p.data, p.width, p.height);
          if (code) {
            closed = true;
            clearInterval(timer);
            stream?.getTracks().forEach((t) => t.stop());
            result.current(code.data);
          }
        }, 200);
      } catch (e) {
        if (!closed) setError(e instanceof Error ? e.message : String(e));
      }
    }
    void open();
    return () => {
      closed = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <Modal title={tr("Сканировать QR-код")} onClose={onClose}>
      <video
        ref={video}
        playsInline
        muted
        style={{ width: "100%", borderRadius: 20 }}
      />
      <p>{tr("Наведи камеру на код в Поле на другом устройстве.")}</p>
      {error && (
        <p role="alert">{localizeError(error.replace(/^Error:\s*/, ""))}</p>
      )}
    </Modal>
  );
}
