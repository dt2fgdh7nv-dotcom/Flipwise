// The full-stage photo: starts the ray tracer, shows progress and saves the result.
import { useEffect, useRef, useState } from "https://cdn.jsdelivr.net/npm/htm@3.1.1/preact/standalone.module.js";
import { load3D } from "../load3d.js";
import { capability } from "../claude.js";
import { html } from "../ui.js";

export function PhotoOverlay({ name, onClose }) {
  const render = useRef(null);
  const [samples, setSamples] = useState(0);
  const [state, setStateText] = useState("preparing"); // preparing | rendering | done | failed
  const [downloads, setDownloads] = useState(null);
  const [note, setNote] = useState("");

  useEffect(() => { capability("downloads").then(setDownloads); }, []);
  useEffect(() => {
    let cancelled = false;
    // Two frames, so the "Preparing" message is on screen and the view has settled before the heavy work.
    const start = () => requestAnimationFrame(() => requestAnimationFrame(async () => {
      if (cancelled) return;
      try {
        const { startPhoto, studio } = await load3D();
        const photo = await startPhoto(studio(), {
          onLost: () => setStateText("failed"),
          onProgress: (done, target) => {
            setSamples(done);
            setStateText(done >= target ? "done" : "rendering");
          },
        });
        if (cancelled) return photo.dispose();
        render.current = photo;
      } catch (error) {
        console.error(error);
        setStateText("failed");
      }
    }));
    setTimeout(start, 250);
    return () => {
      cancelled = true;
      render.current?.dispose();
      render.current = null;
    };
  }, []);

  const save = async () => {
    try {
      const data = await render.current.blob();
      await downloads.save({ filename: `flipwise-${name}-photo.jpg`, data });
      setNote("Saved.");
    } catch (error) {
      setNote(error?.code === "declined" ? "Cancelled." : "Could not save here. Take a screenshot instead.");
    }
  };

  return html`
    <div class="photo-overlay">
      <div class="photo-bar" role="status">
        <span>${state === "failed" ? "This device could not ray trace the picture. The normal 3D view still works."
          : state === "preparing" || !samples ? "Preparing the photo…"
          : state === "done" ? "Photo ready."
          : `Developing… ${samples} ${samples === 1 ? "pass" : "passes"}. It gets sharper the longer you wait.`}</span>
        ${note ? html`<span>${note}</span>` : null}
        ${downloads && samples > 8 ? html`<button type="button" id="save-photo" onClick=${save}>Save picture</button>` : null}
        <button type="button" id="close-photo" onClick=${onClose}>Back to 3D</button>
      </div>
    </div>`;
}
