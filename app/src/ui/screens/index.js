// Screen registry. Add new screens here (or call registerScreen from your own module and import it here).
// Registering a screen with the same id or path as a placeholder replaces the placeholder.
import { registerScreen } from '../router.js';
import { homeScreen } from './home.js';
import { rulesIndexScreen, rulesListScreen, rulesDetailScreen } from './rules.js';
import { settingsScreen } from './settings.js';
import { newGamePlaceholder, gamePlaceholder, teamsPlaceholder, notFoundScreen } from './placeholder.js';

export function registerAllScreens() {
  for (const s of [homeScreen, rulesIndexScreen, rulesListScreen, rulesDetailScreen, settingsScreen, newGamePlaceholder, gamePlaceholder, teamsPlaceholder, notFoundScreen]) registerScreen(s);
}
