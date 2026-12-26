import { scan } from "../scanner.js";
import { Button, Field, Notice, TopBar, html, useEffect, useRef, useState } from "../ui.js";

const PROBLEMS = {
  NotAllowedError:
    "The camera isn't allowed. Close W app completely, open it again, and tap Allow. To allow it for good, open Settings, Apps, Safari, Camera, and choose Allow.",
};

/** Scans a barcode and looks it up, to log it or for a meal. */
export function Scan({ app, mealId }) {
  const { log, nav } = app;
  const video = useRef(null);
  const isOpen = useRef(true);
  const [state, setState] = useState("scanning");
  const [problem, setProblem] = useState(null);
  const [typed, setTyped] = useState("");

  async function lookUp(barcode) {
    setState("looking up");
    const result = await log.findByBarcode(barcode);
    // Went back in the meantime.
    if (!isOpen.current) return;
    if (result.kind === "Found") nav.replace("AddFood", { foodId: result.food.id, mealId });
    else nav.replace("FoodForm", { barcode, mealId, name: result.name ?? "", reason: result.kind });
  }

  useEffect(() => () => void (isOpen.current = false), []);
  useEffect(() => {
    if (state !== "scanning") return;
    let stop = null;
    const start = () => {
      setProblem(null);
      stop = scan(video.current, {
        onBarcode: lookUp,
        onProblem: (error) => {
          setProblem(PROBLEMS[error.name] ?? "The camera didn't start. Close W app completely and open it again.");
          setState("typing");
        },
      });
    };
    // The iPhone stops the camera while another app is open.
    const onVisibility = () => {
      stop?.();
      if (document.visibilityState === "visible") start();
    };
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stop?.();
    };
  }, [state]);

  const barcode = typed.replace(/\s/g, "");
  const canLookUp = /^\d{8,14}$/.test(barcode);
  return html`
    <${TopBar} title=${mealId ? "Scan an ingredient" : "Scan"} onBack=${nav.back} />
    ${state === "typing"
      ? html`
          <div class="scroll stack">
            ${problem && html`<${Notice}>${problem}<//>`}
            <${Field} label="Number below the barcode" placeholder="Number below the barcode" isNumber autofocus=${!problem} value=${typed} onInput=${setTyped} />
          </div>
          <footer>
            <${Button} kind="quiet" onClick=${() => setState("scanning")}>Camera<//>
            <${Button} wide disabled=${!canLookUp} onClick=${() => lookUp(barcode)}>Look it up<//>
          </footer>
        `
      : html`
          <div class="camera">
            <video ref=${video} playsinline muted autoplay></video>
            <div class="scan-frame"></div>
            <p class="scan-hint">${state === "looking up" ? "Looking it up…" : "Hold the barcode in the frame"}</p>
          </div>
          <footer><${Button} kind="quiet" wide disabled=${state === "looking up"} onClick=${() => setState("typing")}>Type the number<//></footer>
        `}
  `;
}
