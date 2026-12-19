// Game area (new-game wizard, game screen, scoreboard). Owner: lead.
// Same ids/paths as the placeholders, so these replace them in the registry.
import { renderWizard } from '../game/wizard.js';
import { renderPlay } from '../game/play.js';

export const gameScreens = [
  { id: 'game-new', path: '/game/new', nav: 'game', render: renderWizard },
  { id: 'game', path: '/game', nav: 'game', render: renderPlay },
];
