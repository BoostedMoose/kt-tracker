// Kill teams area (roster list, team editor, operative editor, import/export). Owner: roster workstream.
// Teams are user data on this device only (decision D5); storage and validation live in core/roster.js.
import { teamListScreen } from '../roster/list-view.js';
import { teamEditorScreen } from '../roster/team-editor.js';
import { operativeEditorScreen } from '../roster/operative-editor.js';

export const teamsScreens = [teamListScreen, teamEditorScreen, operativeEditorScreen];
