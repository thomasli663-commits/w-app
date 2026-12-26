# W app

A calorie app for the Home Screen of an iPhone: scan a barcode, type the grams, done. It works without a connection, and everything you enter stays on the phone.

Open the page in Safari, tap **Share**, then **Add to Home Screen**.

## How it's made

Plain web pages without a build step. The screens are in `js/screens/`, the calorie rules in `js/nutrition.js`, saving in `js/store.js`, and the backup file in `js/backup.js`.

- Try it: `python3 -m http.server`, then open http://localhost:8000
- Test it: `npm install`, then `npm test`. `tests/app.e2e.js` uses the whole app in Chrome.
- Before every upload: `npm run release`. It gives `sw.js` a new version. Without it, phones keep the old files.

## Sources

- Basic foods: Max Rubner-Institut (2025), Bundeslebensmittelschlüssel (BLS) 4.0, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), shortened for this app
- Products: [Open Food Facts](https://world.openfoodfacts.org), Open Database License
- [Preact and htm](https://github.com/developit/htm), [zxing-wasm](https://github.com/Sec-ant/zxing-wasm), and the font Barlow. Their licenses are next to them.
