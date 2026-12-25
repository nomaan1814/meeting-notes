// Window entry point: sets up each screen.
import { initNavigation, show } from './router';
import { initAuth } from './views/auth';
import { initHome } from './views/home';
import { initNotes } from './views/notes';
import { initRecord } from './views/record';
import { initTrash } from './views/trash';

initNavigation();
initHome();
initRecord();
initNotes();
initTrash();
// Nothing is shown until someone is signed in
initAuth(() => show('home'));
