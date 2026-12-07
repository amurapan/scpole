let engine: Promise<typeof import("hls.js").default> | undefined;
export const hlsEngine = () =>
  (engine ||= import("hls.js")
    .then((module) => module.default)
    .catch((error) => {
      engine = undefined;
      throw error;
    }));
