// All data in one file: to bring it over from the Pixel, and as a backup.

import { BackupError, allRows, countRows, readBackup, writeBackup } from "../backup.js";
import { dayOf, daysBetween } from "../dates.js";
import { formatDate, formatKcal } from "../format.js";
import { VERSION } from "../version.js";
import { Button, Notice, TopBar, ValueRow, html, useRef, useState } from "../ui.js";

/** When the last backup was made, in a few words. */
export function lastBackup(store, today) {
  const saved = store.get("notes", "backup");
  if (!saved) return "None yet";
  const days = daysBetween(saved.date, today);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
}

function download(file) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export function Data({ app }) {
  const { log, nav, store } = app;
  const picker = useRef(null);
  const [problem, setProblem] = useState(null);
  const [found, setFound] = useState(null);
  const today = log.today();
  const isEmpty = app.isEmpty();

  async function save() {
    setProblem(null);
    const file = new File([writeBackup(store, { savedAt: log.now().toISOString(), savedBy: `iPhone ${VERSION}` })], `w-app-backup-${today}.json`, {
      type: "application/json",
    });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else download(file);
    } catch (error) {
      if (error.name !== "AbortError") setProblem("The file couldn't be saved. Try again.");
      return;
    }
    store.put("notes", { key: "backup", date: today });
  }

  async function choose(event) {
    const input = event.target;
    const [file] = input.files;
    if (!file) return;
    setProblem(null);
    setFound(null);
    try {
      setFound(readBackup(await file.text()));
    } catch (error) {
      setProblem(error instanceof BackupError ? error.message : "The file couldn't be opened. Try again.");
    }
    input.value = "";
  }

  async function bringIn() {
    const before = allRows(store);
    store.replaceAll(found.rows);
    await store.saved();
    nav.backTo("Today");
    app.show("All your data is here", () => store.replaceAll(before));
  }

  return html`
    <${TopBar} title="Backup" onBack=${nav.back} />
    <div class="scroll stack">
      ${problem && html`<${Notice}>${problem}<//>`}
      ${found
        ? html`<${Preview} found=${found} today=${today} isEmpty=${isEmpty} onBringIn=${bringIn} onCancel=${() => setFound(null)} />`
        : html`
            <section class="card">
              <p class="bold">Bring in a file</p>
              <p class="quiet-text">
                From the Pixel, or a backup from this app. You see what's in it before anything changes.
              </p>
              <input ref=${picker} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange=${choose} />
              <${Button} kind=${isEmpty ? "gold" : "quiet"} wide onClick=${() => picker.current.click()}>Choose the file<//>
            </section>
            ${!isEmpty &&
            html`
              <section class="card">
                <p class="bold">Save everything in a file</p>
                <p class="quiet-text">
                  Your data is only on this iPhone. If you delete the app's icon, it's gone, so save a file now and then, for example to iCloud Drive.
                </p>
                <${Button} wide onClick=${save}>Save a backup<//>
              </section>
              <${ValueRow} label="Last backup" value=${lastBackup(store, today)} />
            `}
          `}
      <p class="small quiet-text">Version ${VERSION}</p>
    </div>
  `;
}

function Preview({ found, today, isEmpty, onBringIn, onCancel }) {
  const [isRunning, setIsRunning] = useState(false);
  const saved = new Date(found.savedAt);
  return html`
    <section class="card">
      <p class="bold">In this file</p>
      ${!Number.isNaN(saved.getTime()) && html`<p class="small quiet-text">Saved ${formatDate(dayOf(saved), today)}</p>`}
      <div>${countRows(found.rows).map(([label, count]) => html`<${ValueRow} label=${label} value=${formatKcal(count)} />`)}</div>
    </section>
    ${!isEmpty && html`<${Notice}>This takes the place of everything that is in the app now.<//>`}
    <div class="buttons">
      <${Button} kind="quiet" onClick=${onCancel}>Cancel<//>
      <${Button}
        wide
        disabled=${isRunning}
        onClick=${() => {
          setIsRunning(true);
          onBringIn();
        }}
      >
        ${isEmpty ? "Bring it in" : "Replace"}
      <//>
    </div>
  `;
}
