// Move ratings, their icons and chess notation.
import { svg, piece } from './ui.js';
import { roleOf } from './chess.js';

// Best to worst. `is` completes "Nf3 ...", `why` explains the rating.
export const KINDS = {
  checkmate: { label: 'Checkmate', is: 'is checkmate', why: 'The move that ended the game.' },
  brilliant: { label: 'Brilliant', is: 'is brilliant', why: 'A sacrifice that works.' },
  great: { label: 'Great', is: 'is a great move', why: 'Clearly better than every other move.' },
  tricky: { label: 'Tricky', is: 'is tricky', why: 'Sound, with only one good answer.' },
  best: { label: 'Best', is: 'is best', why: 'The engine agrees.' },
  excellent: { label: 'Excellent', is: 'is excellent', why: 'Almost as good as the best move.' },
  good: { label: 'Good', is: 'is good', why: 'A little weaker than the best move.' },
  book: { label: 'Book', is: 'is a book move', why: 'A known opening move.' },
  forced: { label: 'Forced', is: 'is forced', why: 'The only legal move.' },
  inaccuracy: { label: 'Inaccuracy', is: 'is an inaccuracy', why: 'Gave away a small edge.' },
  mistake: { label: 'Mistake', is: 'is a mistake', why: 'Gave away a clear edge.' },
  miss: { label: 'Miss', is: 'is a miss', why: 'Missed the chance to punish the last move.' },
  blunder: { label: 'Blunder', is: 'is a blunder', why: 'Gave away a lot.' },
  event: { label: 'Out of time', is: '', why: 'Not a move: a player ran out of time.' }
};

const dot = x => ['circle', { cx: x, cy: 17.3, r: 1.55 }], bang = x => [['path', { d: `M${x - 1.6} 5.3h3.2l-.55 8.600h-2.100z` }], dot(x)];
const ask = x => [['path', { class: 'ln', d: `M${x - 2.6} 8.700a2.700 2.700 0 1 1 4.300 2.200c-1.100.8-1.600 1.300-1.600 2.800` }], dot(x + .1)];
const line = d => [['path', { class: 'ln', d }]], shape = (...ds) => ds.map(d => ['path', { d }]);
const ART = {
  checkmate: line('M9.800 6l-1.300 12M15.500 6l-1.300 12M6.300 9.800h12M5.700 14.200h12'), brilliant: [...bang(8.7), ...bang(15.3)], great: bang(12), tricky: [...bang(7.6), ...ask(14.8)],
  best: shape('M12 4.800l2.150 4.700 5.100.6-3.800 3.500 1 5.100L12 16.100l-4.450 2.600 1-5.100-3.800-3.500 5.100-.6z'),
  excellent: shape('M5.500 10.800h2.700v7.200H5.500z', 'M9.200 10.900l2.700-5.700c1.500 0 2.300 1 2 2.500l-.5 2.300h3.900c1.100 0 1.800.9 1.600 2l-.9 4.500c-.2.900-.9 1.500-1.800 1.500h-4.700c-.8 0-1.600-.2-2.300-.6z'),
  good: line('M6.500 12.400l3.700 3.700 7.300-7.800'), book: shape('M11.400 8c-1.700-1.300-3.800-1.700-6.200-1.600v9.900c2.400-.1 4.500.3 6.200 1.600z', 'M12.600 8c1.700-1.300 3.800-1.700 6.200-1.600v9.900c-2.400-.1-4.500.3-6.200 1.600z'),
  forced: line('M6 12h11M12.800 7.500l4.500 4.500-4.500 4.500'), inaccuracy: [...ask(8.2), ...bang(16.4)], mistake: ask(12), miss: line('M7.800 7.800l8.400 8.400M16.200 7.800l-8.400 8.400'), blunder: [...ask(7.6), ...ask(16.2)],
  event: line('M12 6.200v6l3.800 2.300')
};
export const moveIcon = kind => svg('svg', { class: 'ci ci-' + kind, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('circle', { class: 'bg', cx: 12, cy: 12, r: 12 }), ...ART[kind].map(([t, a]) => svg(t, a)));

// Notation with small piece pictures in place of letters.
export function notation(m) {
  if (m.uci === 'timeout') return [m.san];
  return m.san.replace(/^([A-Z]?)([a-n]\d+)-/, '$1$2 ').split(/([KQRBN])/).filter(Boolean).map(t => /^[KQRBN]$/.test(t) ? piece('white', roleOf(t), 'fig') : t);
}
export const spent = ms => ms < 59950 ? (ms / 1000).toFixed(1) + 's' : Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0');
export const scoreText = g => g.reason === 'cancelled' || g.boardSize === 14 ? null : g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½';
