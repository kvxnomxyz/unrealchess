// A four-by-four picture of each mode's rule. New API modes fall back to a plain position.
import { h, piece } from './ui.js';
import { roleOf } from './chess.js';
// [rows, lime squares, coral squares]; squares count from the top left, 0 to 15.
const S = {
  standard: ['.r.k/.pp./.N../.K.R', '', '1'], materialfish: ['qrbn/pppp/..../...K', '0,1,2,3', ''], reversefish: ['...k/..../PP../QRBK', '3', ''],
  brilliantfish: ['..rk/..pp/..../.q.K', '', '2'], premovefish: ['.k../..n./..../P..K', '6,12', ''], trickyfish: ['.k.r/.../.n../Q.K.', '9', '12,14'],
  gamblefish: ['...k/.q../P.P./..K.', '', '5'], guessyfish: ['..k./..../.p../R..K', '9', '12'],
  atomic: ['n.pk/.xb./p.r./...K', '', '0,1,2,4,5,6,8,9,10'], antichess: ['..../.p../Q.../....', '', '5'], crazyhouse: ['..k./p.../..N./.K..', '10', ''],
  'king-of-the-hill': ['r..k/.K../..../R...', '5,6,9,10', ''], 'three-check': ['.k../..../.R../..K.', '', '1'], horde: ['rqkr/..../PPPP/PPPP', '8,9,10,11,12,13,14,15', ''],
  'racing-kings': ['..../k..K/..../rn.R', '0,1,2,3', ''], chess960: ['nrkb/pppp/PPPP/NRKB', '0,3', ''], 'no-castling': ['..k./..../..../K..R', '', '12,15'],
  'no-en-passant': ['.p../..../.pP./....', '', '5'], 'single-step': ['..../..../.P../....', '5', '1'], 'must-capture': ['..q./.p../..P./K...', '5', ''],
  'one-check': ['..k./..../..../K.R.', '', '2'], 'five-check': ['.k../B.../..../.RQK', '', '1'], 'first-blood': ['..p./..../..N./....', '', '2'],
  'queen-hunt': ['..q./..../N.../..K.', '', '2'], 'promotion-race': ['..../.P../..p./....', '1,14', ''], 'knight-promotion': ['.N../.P../..../k..K', '1', ''],
  'queen-promotion': ['.Q../.P../..../k..K', '1', ''], 'knight-army': ['nnkn/..../..../NNKN', '', ''], 'bishop-army': ['bbkb/..../..../BBKB', '', ''], 'rook-army': ['rrkr/..../..../RRKR', '', ''],
  queenless: ['r.kb/pppp/PPPP/R.KB', '', '1,13'], 'pawn-endgame': ['..k./pppp/PPPP/..K.', '', ''], 'knight-odds': ['rnbq/pppp/PPPP/R.BQ', '', '13'], 'rook-odds': ['rnbq/pppp/PPPP/.NBQ', '', '12'],
  'queen-odds': ['rnbq/pppp/PPPP/RNB.', '', '15'], dunsany: ['rqkr/pppp/PPPP/PPPP', '', '']
};
const FOUR = { red: [[4, 7], [3, 7], [3, 6], [4, 6]], blue: [[0, 3], [0, 4], [1, 3], [1, 4]], yellow: [[3, 0], [4, 0], [3, 1], [4, 1]], green: [[7, 4], [7, 3], [6, 3], [6, 4]] };
export function scene(id) {
  if (id === 'four-player') {
    const el = h('div', { class: 'scene four', 'aria-hidden': 'true' });
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const out = (x < 2 || x > 5) && (y < 2 || y > 5), c = h('i', { class: out ? 'out' : (x + y) % 2 ? 'dark' : 'light' });
      for (const [color, at] of Object.entries(FOUR)) { const i = at.findIndex(p => p[0] === x && p[1] === y); if (i >= 0) c.append(piece(color, ['king', 'queen', 'pawn', 'pawn'][i])); }
      el.append(c);
    }
    return el;
  }
  const [rows, lime, coral] = S[id] || S.standard, has = (list, i) => list.split(',').includes(String(i)), el = h('div', { class: 'scene', 'aria-hidden': 'true' });
  rows.split('/').forEach((row, y) => [...row.padEnd(4, '.')].forEach((c, x) => {
    const i = y * 4 + x, role = roleOf(c);
    el.append(h('i', { class: ((x + y) % 2 ? 'dark' : 'light') + (has(lime, i) ? ' lime' : '') + (has(coral, i) ? ' coral' : '') }, role && piece(c === c.toLowerCase() ? 'black' : 'white', role)));
  }));
  return el;
}
