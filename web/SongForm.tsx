import type { Song } from '../shared/types.ts';
import type { SongInput } from './api.ts';

export function SongForm(props: { song?: Song; submit: string; onSave: (song: SongInput) => void }) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        props.onSave(Object.fromEntries(new FormData(event.currentTarget)) as SongInput);
      }}
    >
      <input name="title" placeholder="Назва" required maxlength={100} defaultValue={props.song?.title ?? ''} />
      <input name="song_key" placeholder="Тональність" defaultValue={props.song?.song_key ?? ''} />
      <input name="tempo" type="number" min="1" max="399" placeholder="Темп" defaultValue={String(props.song?.tempo ?? '')} />
      <button class="primary">{props.submit}</button>
    </form>
  );
}
