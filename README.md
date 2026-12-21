# Where to stream

Type a movie or TV show. The page tells you which country to set your VPN to, on the services you already pay for, and draws it on a map. Below that is the full list: every country and service, split into subscription, free, rent and buy.

## Use it
1. Open the page (the GitHub Pages link, or `npm start` and go to http://localhost:8080). Opening `index.html` as a file won't work, because browsers block the page's scripts there.
2. Paste a free TMDB key. The page shows you how to get one. It's saved only in your browser and sent only to TMDB.
3. Open your setup (the button at the top right) and choose your home country and services.

## How the answer is picked
First match wins:
1. On one of your services at home
2. Free at home
3. On one of your services abroad, nearest country first
4. Free abroad
5. On another service, or to rent or buy

"Major" hides small local services. It never hides one of yours.

A country you mark "Not on my VPN" is skipped from then on. Small overseas territories, such as French Polynesia, are only suggested when nowhere else has the title.

## Files
| File | What it does |
|---|---|
| `js/listings.js` | Works out the answer and the lists |
| `js/services.js` | Merges TMDB's duplicate entries into real services. Add a service to "Major" here |
| `js/places.js` | Country names, nicknames ("UK"), distances, home country |
| `js/tmdb.js` | The only file that uses the network |
| `js/map.js`, `world.json` | The map. `tools/build-map.mjs` regenerates `world.json` |
| `js/app.js`, `style.css` | The page itself |

There's no build step: what's in the repo is what runs. `npm test` checks the logic.

## Notes
- Streaming data from JustWatch, through TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.
- Many streaming services' terms forbid using a VPN to reach another country's catalogue, even with a paid account. Check your service's terms.
- Map shapes: Natural Earth (public domain). Typeface: Radio Canada (SIL Open Font License, `fonts/OFL.txt`).
