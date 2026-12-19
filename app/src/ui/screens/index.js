// Screen registry. Add new screens here (or call registerScreen from your own module and import it here).
// Registering a screen with the same id or path as a placeholder replaces the placeholder.
// Area modules (teams.js, game.js, combat.js) each export an array of screens, so different owners never edit this file.
import { registerScreen } from '../router.js';
import { homeScreen } from './home.js';
import { rulesIndexScreen, rulesListScreen, rulesDetailScreen } from './rules.js';
import { settingsScreen } from './settings.js';
import { notFoundScreen } from './placeholder.js';
import { teamsScreens } from './teams.js';
import { gameScreens } from './game.js';
import { combatScreens } from './combat.js';
import { mapgenScreens } from './mapgen.js';
import { helpDiagramsScreen } from './help.js';

export function registerAllScreens() {
  const base = [homeScreen, rulesIndexScreen, rulesListScreen, rulesDetailScreen, settingsScreen];
  for (const s of [...base, ...teamsScreens, ...gameScreens, ...combatScreens, ...mapgenScreens, helpDiagramsScreen, notFoundScreen]) registerScreen(s);
}
