// Reads barcodes from the camera. Safari has no barcode reader of its own, so this brings one (ZXing).

const VIDEO = { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } };
const PAUSE_MS = 60;
/** Read twice in a row, so that a blurred picture can't give a wrong number. */
const READS_NEEDED = 2;

let loading = null;

/** Loads the reader once. It is stored with the app, so this also works offline. */
export function loadReader() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("../vendor/zxing-reader.js", import.meta.url).href;
    script.onload = () => {
      const reader = globalThis.ZXingWASM;
      reader.prepareZXingModule({
        overrides: { locateFile: () => new URL("../vendor/zxing_reader.wasm", import.meta.url).href },
      });
      resolve(reader);
    };
    script.onerror = () => {
      loading = null;
      reject(new Error("The barcode reader didn't load"));
    };
    document.head.append(script);
  });
  return loading;
}

/** The number of the barcode in the picture, or null. */
export async function readBarcode(reader, image) {
  const [found] = await reader.readBarcodes(image, {
    formats: ["EAN13", "EAN8", "UPCA", "UPCE"],
    tryHarder: true,
    maxNumberOfSymbols: 1,
  });
  return found?.isValid && /^\d{8,14}$/.test(found.text) ? found.text : null;
}

/** Shows the camera in the video element and calls onBarcode once. Returns a function that stops it. */
export function scan(video, { onBarcode, onProblem }) {
  let isStopped = false;
  let stream = null;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });

  function stop() {
    isStopped = true;
    stream?.getTracks().forEach((track) => track.stop());
  }

  async function run() {
    const camera = navigator.mediaDevices?.getUserMedia({ video: VIDEO, audio: false });
    if (!camera) throw new Error("No camera");
    stream = await camera;
    if (isStopped) return stop();
    const [track] = stream.getVideoTracks();
    // Small codes get larger without holding the phone too close to focus.
    const zoom = track.getCapabilities?.().zoom;
    if (zoom?.max >= 2) await track.applyConstraints({ advanced: [{ zoom: Math.max(zoom.min, 2) }] }).catch(() => {});
    video.srcObject = stream;
    await video.play();
    const reader = await loadReader();

    let last = null;
    let reads = 0;
    while (!isStopped) {
      if (video.videoWidth > 0) {
        // Only the middle, where the frame is. That's faster, and no other product is read by mistake.
        const width = Math.round(video.videoWidth * 0.9);
        const height = Math.round(video.videoHeight * 0.5);
        canvas.width = width;
        canvas.height = height;
        context.drawImage(video, (video.videoWidth - width) / 2, (video.videoHeight - height) / 2, width, height, 0, 0, width, height);
        const barcode = await readBarcode(reader, context.getImageData(0, 0, width, height));
        if (barcode) {
          reads = barcode === last ? reads + 1 : 1;
          last = barcode;
        }
        if (reads >= READS_NEEDED && !isStopped) {
          stop();
          onBarcode(barcode);
          return;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
  }

  run().catch((error) => {
    if (isStopped) return;
    stop();
    onProblem(error);
  });
  return stop;
}
