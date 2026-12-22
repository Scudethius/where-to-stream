// Puts the best option into words. Every sentence has to be true of all the listings, not just the ones on show.
import { bestOption, filterOffers } from './listings.js';
import { distance, inSentence } from './places.js';

const streams = o => o.kind === 'sub' || o.kind === 'free';

// scope: which services the list below is set to. hidden: whether that setting leaves the answer out of it.
export function verdict(offers, { home, mine, skip = new Set(), season = 0, scope = 'all' }) {
  const best = bestOption(offers, { home, mine, skip }), what = season ? 'this season' : 'it';
  if (!best && offers.length) {
    return { best, hidden: false, say: 'Only in countries you’ve skipped', more: [`Every country that has ${what} is on your list of countries your VPN doesn’t have.`] };
  }
  if (!best) {
    return { best, hidden: false, say: season ? 'No listings found for this season' : 'No listings found', more: [`None of the countries we check has ${what} to stream, rent or buy right now.`] };
  }

  const there = inSentence(best.cc), far = distance(home, best.cc), away = far && `About ${far} away.`, others = best.countries - 1;
  const elsewhere = others > 0 && `Your services also have it in ${others === 1 ? '1 other country' : others + ' other countries'}${best.skipped ? ' you haven’t skipped' : ''}.`;

  const own = offers.filter(o => mine.has(o.key)), ownStreams = own.some(streams);
  const noneMine = mine.size > 0 && (ownStreams ? `Your services only have ${what} in countries you’ve skipped.`
    : own.length ? `Your services only have ${what} to rent or buy.`
      : `None of your services have ${what} in any country.`);

  // When paying for it is the best there is, say whether that's because nobody streams it or because of a skipped country.
  const streamed = offers.filter(streams), skippedOnly = streamed.length > 0 && streamed.every(o => o.cc !== home && skip.has(o.cc));
  const whyPay = !streamed.length ? [`No streaming service has ${what} in any country.`]
    : [noneMine, skippedOnly && !ownStreams && `Streaming services only have ${what} in countries you’ve skipped.`];
  const pay = best.kinds.has('rent') && best.kinds.has('buy') ? 'Rent or buy it' : best.kinds.has('rent') ? 'Rent it' : 'Buy it';

  const [say, more] = {
    'mine-home': ['Watch it at home', ['It’s on one of your services, so no VPN needed.', elsewhere]],
    'free-home': ['Free at home', ['No VPN or subscription needed.']],
    'sub-home': ['Available at home', [noneMine, 'You’d need a subscription.']],
    'pay-home': [`${pay} at home`, whyPay],
    'mine-away': [`Set your VPN to ${there}`, ['It’s on one of your services there.', away, elsewhere]],
    'free-away': [`Free in ${there}`, [noneMine, 'Set your VPN there and you won’t need a subscription.', away]],
    'sub-away': [`Set your VPN to ${there}`, [noneMine, 'You’d need a subscription there.', away]],
    'pay-away': [`${pay} in ${there}`, [...whyPay, away]],
  }[best.type];

  const hidden = !filterOffers(best.offers, { scope, mine }).length;
  const note = hidden && `The list below only shows ${scope === 'mine' ? 'your' : 'major'} services, so it isn’t there.`;
  return { best, hidden, say, more: [...more, note].filter(Boolean) };
}
