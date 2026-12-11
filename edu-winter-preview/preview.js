import {setupScores} from './scores.js';
const el = id => document.getElementById(id);
setupScores(null, el);
el('scoreDemo').click();
