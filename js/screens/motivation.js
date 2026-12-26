import { Button, TextButton, TopBar, html, useOnce, useRef } from "../ui.js";

/** Adds and deletes the photos that are shown when the app opens. */
export function Motivation({ app }) {
  const { motivation, nav } = app;
  const picker = useRef(null);
  const add = async (event) => {
    const input = event.target;
    await motivation.add(input.files);
    input.value = "";
  };
  return html`
    <${TopBar} title="Motivation" onBack=${nav.back} />
    <div class="scroll stack">
      <p class="quiet-text">
        Choose photos that push you. One shows up as a small card when you open the app, once a day, and whenever you tap the flame. They stay on
        this phone.
      </p>
      <div class="photos">
        ${motivation.photos().map(
          ({ id, url }, i) => html`
            <button key=${id} onClick=${() => nav.open("Photo", { id })}><img src=${url} alt=${`Photo ${i + 1}`} /></button>
          `,
        )}
      </div>
    </div>
    <footer>
      <input ref=${picker} type="file" accept="image/*" multiple hidden aria-label="Photos" onChange=${add} />
      <${Button} wide onClick=${() => picker.current.click()}>Add photos<//>
    </footer>
  `;
}

/** One photo as large as possible, with a way to delete it. */
export function Photo({ app, id }) {
  const { motivation, nav } = app;
  const once = useOnce();
  const photo = motivation.photos().find((saved) => saved.id === id);
  if (!photo) return null;
  const remove = once(() => {
    nav.back();
    app.show("Photo deleted", motivation.delete(id));
  });
  return html`
    <${TopBar} title="" onBack=${nav.back}><${TextButton} danger onClick=${remove}>Delete<//><//>
    <div class="whole-photo"><img src=${photo.url} alt="Your photo" /></div>
  `;
}

/** A small card over the screen. A tap anywhere closes it. */
export const Greeting = ({ photo, onClose, onManage }) => html`
  <div class="greeting" role="dialog" aria-label="Your photo">
    <button class="greeting-close" aria-label="Close" onClick=${onClose}></button>
    <img src=${photo.url} alt="Your photo" onClick=${onClose} onError=${onClose} />
    ${onManage && html`<${TextButton} quiet onClick=${onManage}>Manage photos<//>`}
  </div>
`;
