import { frame } from './frame';
import { GROUPS, ITEMS } from './items';
import './style.css';
frame({
  name: 'Delta', about: 'Rivers, floods, cyclones and the people who live with them', strip: `${ITEMS.length} working models of delta land`, foot: 'The models are simplified and most places are invented. Do not use them for real flood advice. Your plans are saved only in this browser.', groups: GROUPS, items: ITEMS,
  hero: async () => ({ lab: (await import('./labs/surge')).lab, line: 'The Bhola cyclone of 1970, pushing the sea into the river mouths.' }),
  home: { how: ['Every picture here was taken from the page it opens. Open one and it runs in your own browser.', 'Water, mud, salt and storms follow simplified forms of the equations that engineers use. The heaviest ones are written in Rust.'], tries: ['Move a real cyclone 100 km and see who it hits.', 'Grow a delta, then dam the river that feeds it.', 'Find how many people on the roof sink a launch.'], limits: ['Each page says at the bottom what it leaves out.'] },
});
