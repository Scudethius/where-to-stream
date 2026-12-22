# Where to Stream

Type any movie or TV show and see which streaming services carry it in which countries, split into subscription, free, rent and buy.

There are two versions while the new one is being checked:
- **The original**, `index.html` and `style.css`. It also works opened straight from your computer, as long as the `preview/` folder is beside it: both pages share its pictures and fonts.
- **The preview**, `preview/`. Tells you which country to set your VPN to, on the services you pay for, and draws it on a map. It needs a web address: use the GitHub Pages link ending in `/preview/`, or run `npm start` and go to http://localhost:8080/preview/.

## Use it
1. Open the page and paste a free TMDB key. The page shows you how to get one. It's saved only in your browser and sent only to TMDB.
2. In the preview, open your setup (top right) and choose your home country and services. On the original, tap "Add to mine".

Search tips for the preview: add a year to find a remake ("dune 1984"), and use All, Movies or TV shows to narrow the results.

## How the preview picks its answer
First match wins:
1. On one of your services at home
2. Free at home
3. On one of your services abroad, nearest country first
4. Free abroad
5. On another service, or to rent or buy

"Major" hides small local services. It never hides one of yours. If it hides the answer itself, the page says so and offers to show it. A country you mark "Not on my VPN" is skipped from then on. Small overseas territories are only suggested when nowhere else has the title. Distances are approximate, between main cities.

## Files in `preview/`
| File | What it does |
|---|---|
| `js/listings.js` | Works out the best option and the lists |
| `js/verdict.js` | Puts the best option into words |
| `js/services.js` | Merges TMDB's duplicate entries into real services. Add a service to "Major" here |
| `js/places.js` | Country names, nicknames ("UK"), distances, home country |
| `js/settings.js` | Reads saved settings back safely |
| `js/tmdb.js` | The only file that uses the network |
| `js/map.js`, `world.json` | The map. `tools/build-map.mjs` regenerates `world.json` |
| `js/app.js`, `style.css` | The page itself |
| `brand.css` | The look both pages share: colours, type, header, search box, key ticket |
| `icons/`, `fonts/` | Pictures and typefaces, used by both pages |

## Tests
There's no build step: what's in the repo is what runs. `npm test` checks the logic. `npm run test:browser` opens both pages in a real browser with made-up titles, and needs `npm install` and `npx playwright install chromium` once. GitHub runs both on every pull request.

## Notes
- Streaming data from JustWatch, through TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.
- Many streaming services' terms forbid using a VPN to reach another country's catalogue, even with a paid account. Check your service's terms.
- Map shapes: Natural Earth (public domain). Typefaces: Archivo and DM Sans (SIL Open Font License, `preview/fonts/archivo-OFL.txt` and `preview/fonts/dm-sans-OFL.txt`).
