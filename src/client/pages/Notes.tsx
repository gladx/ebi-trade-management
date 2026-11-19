import { Page } from '../app/Shell';
import { NotesFeed } from '../components/NotesPanel';

/** «یادداشت‌ها»: all notes, customer points and tasks, paged. Open to every signed-in user. */
export function NotesPage() {
  return (
    <Page title="یادداشت‌ها">
      <NotesFeed />
    </Page>
  );
}
