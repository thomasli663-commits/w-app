import { Icon, html } from "../ui.js";

/** Only the installed app keeps its data for good, and Safari's data is separate from it. */
export const Install = () => html`
  <main class="screen install">
    <div class="scroll stack">
      <img class="app-icon" src="icons/icon-192.png" alt="" width="84" height="84" />
      <h1>Put W app on your Home Screen</h1>
      <ol class="steps">
        <li>Tap <b>Share</b> <${Icon} name="share" /> at the bottom. If you don't see it, tap <b>•••</b> first.</li>
        <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        <li>Open <b>W app</b> from its icon.</li>
      </ol>
      <p class="quiet-text">This has to be in Safari. Everything else happens in the app.</p>
    </div>
  </main>
`;
