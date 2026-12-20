// Window entry point: sets up each screen.
import { initNavigation, show } from './router';
import { initHome } from './views/home';
import { initNotes } from './views/notes';
import { initRecord } from './views/record';

initNavigation();
initHome();
initRecord();
initNotes();
show('home');
