import { createEffect, createSignal, Match, onSettled, Show, Switch } from 'solid-js';
import type { Instrument } from '../shared/instruments.ts';
import type { Song, SongDetails } from '../shared/types.ts';
import { api, type SongInput } from './api.ts';
import { savedInstrument, saveInstrument } from './preference.ts';
import { SongForm } from './SongForm.tsx';
import { SongList } from './SongList.tsx';
import { SongPage } from './SongPage.tsx';
import { tg } from './telegram.ts';

type Screen = 'list' | 'new' | 'song';

export function App() {
  const [screen, setScreen] = createSignal<Screen>('list');
  const [error, setError] = createSignal('');
  const [admin, setAdmin] = createSignal(false);
  const [songs, setSongs] = createSignal<Song[]>([]);
  const [details, setDetails] = createSignal<SongDetails | undefined>(undefined);
  const [instrument, setInstrument] = createSignal<Instrument>(savedInstrument());
  const chooseInstrument = (value: Instrument) => {
    setInstrument(value);
    saveInstrument(value);
  };

  /** Виконує дію і показує помилку, якщо вона не вдалася. */
  const run = async (action: () => Promise<unknown>) => {
    setError('');
    try {
      await action();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
  };

  const loadSongs = async () => {
    setSongs(await api.songs());
  };

  const open = async (id: number) => {
    setDetails(await api.song(id));
    setScreen('song');
  };

  const back = () => {
    setError('');
    setScreen('list');
  };

  const add = (input: SongInput) =>
    run(async () => {
      const { id } = await api.add(input);
      await loadSongs();
      await open(id);
    });

  /** Зміна відкритої пісні: після неї перечитуємо дані, навіть якщо частина запитів не вдалася. */
  const change = (id: number, action: () => Promise<unknown>) =>
    run(async () => {
      try {
        await action();
      } finally {
        setDetails(await api.song(id));
        await loadSongs();
      }
    });

  const remove = (id: number) =>
    run(async () => {
      await api.remove(id);
      back();
      await loadSongs();
    });

  onSettled(() => {
    tg?.ready();
    tg?.expand();
    tg?.BackButton.onClick(back);
    void run(async () => {
      setAdmin((await api.me()).admin);
      await loadSongs();
    });
    return () => tg?.BackButton.offClick(back);
  });

  createEffect(
    () => screen(),
    (name) => {
      if (name === 'list') tg?.BackButton.hide();
      else tg?.BackButton.show();
    },
  );

  return (
    <main>
      <Show when={error()}>
        <p class="error" role="alert">
          {error()}
        </p>
      </Show>
      {/* У Telegram є власна кнопка «Назад», у браузері потрібна своя. */}
      <Show when={!tg && screen() !== 'list'}>
        <button onClick={back}>‹ До списку</button>
      </Show>
      <Switch>
        <Match when={screen() === 'list'}>
          <Show when={admin()}>
            <button class="primary" onClick={() => setScreen('new')}>
              ➕ Нова пісня
            </button>
          </Show>
          <SongList songs={songs()} onOpen={(id) => run(() => open(id))} />
        </Match>
        <Match when={screen() === 'new'}>
          <h1>Нова пісня</h1>
          <SongForm submit="Додати" onSave={add} />
        </Match>
        <Match when={screen() === 'song' && details()}>
          <SongPage
            details={details()!}
            admin={admin()}
            instrument={instrument()}
            onInstrument={chooseInstrument}
            run={(action) => change(details()!.song.id, action)}
            onDelete={() => remove(details()!.song.id)}
          />
        </Match>
      </Switch>
    </main>
  );
}
