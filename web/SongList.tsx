import { createMemo, createSignal, For, Show } from 'solid-js';
import type { Song } from '../shared/types.ts';

export function SongList(props: { songs: Song[]; onOpen: (id: number) => void }) {
  const [query, setQuery] = createSignal('');

  const sections = createMemo(() => {
    const needle = query().trim().toLocaleLowerCase('uk');
    const groups: { letter: string; songs: Song[] }[] = [];
    for (const song of props.songs) {
      if (!song.title.toLocaleLowerCase('uk').includes(needle)) continue;
      const letter = song.slug.charAt(0).toLocaleUpperCase('uk');
      if (groups.at(-1)?.letter !== letter) groups.push({ letter, songs: [] });
      groups.at(-1)!.songs.push(song);
    }
    return groups;
  });

  return (
    <>
      <input type="search" placeholder="Пошук" value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
      <Show when={sections().length} fallback={<p class="hint">Нічого не знайдено</p>}>
        <For each={sections()}>
          {(section) => (
            <section>
              <h2>{section.letter}</h2>
              <For each={section.songs}>
                {(song) => (
                  <button class="row" onClick={() => props.onOpen(song.id)}>
                    {song.title}
                  </button>
                )}
              </For>
            </section>
          )}
        </For>
      </Show>
    </>
  );
}
