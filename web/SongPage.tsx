import { createSignal, For, Show } from 'solid-js';
import { INSTRUMENTS, type Instrument } from '../shared/instruments.ts';
import type { SongDetails, SongFile } from '../shared/types.ts';
import { api } from './api.ts';
import { Linkified } from './Linkified.tsx';
import { SongForm } from './SongForm.tsx';
import { confirmAction, tg } from './telegram.ts';

interface Props {
  details: SongDetails;
  admin: boolean;
  instrument: Instrument;
  onInstrument: (instrument: Instrument) => void;
  /** Виконує зміну й перечитує пісню. */
  run: (action: () => Promise<unknown>) => Promise<boolean>;
  onDelete: () => Promise<unknown>;
}

export function SongPage(props: Props) {
  const [editing, setEditing] = createSignal(false);
  const id = () => props.details.song.id;
  const text = () => props.details.parts[props.instrument] ?? '';
  const files = () => props.details.files.filter((f) => f.instrument === props.instrument);

  const upload = async (input: HTMLInputElement) => {
    const chosen = [...(input.files ?? [])];
    input.value = '';
    await props.run(async () => {
      for (const file of chosen) await api.upload(id(), props.instrument, file);
    });
  };

  const removeFile = async (file: SongFile) => {
    if (await confirmAction(`Видалити «${file.name}»?`)) await props.run(() => api.removeFile(file.id));
  };

  const removeSong = async () => {
    if (!(await confirmAction(`Видалити «${props.details.song.title}» з усіма матеріалами?`))) return;
    await props.onDelete();
  };

  return (
    <>
      <h1>{props.details.song.title}</h1>
      <p class="hint">
        {[
          props.details.song.song_key && `Тональність: ${props.details.song.song_key}`,
          props.details.song.tempo && `Темп: ${props.details.song.tempo}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>

      <nav>
        <For each={Object.entries(INSTRUMENTS) as [Instrument, string][]}>
          {([key, label]) => (
            <button class={{ active: key === props.instrument }} onClick={() => props.onInstrument(key)}>
              {label}
            </button>
          )}
        </For>
      </nav>

      <Show when={!text() && !files().length && !editing()}>
        <p class="hint">Матеріалів поки немає</p>
      </Show>
      <Show when={text() && !editing()}>
        <pre class={{ lyrics: props.instrument === 'vocal' }}>
          <Linkified text={text()} />
        </pre>
      </Show>

      <For each={files()}>
        {(file) => (
          <figure>
            <Show when={file.mime.startsWith('image/')}>
              <img src={`/files/${file.stored}`} alt={file.name} />
            </Show>
            <Show when={file.mime.startsWith('audio/')}>
              <audio controls src={`/files/${file.stored}`} />
            </Show>
            <Show when={file.mime === 'application/pdf'}>
              <a
                class="file"
                href={`/files/${file.stored}`}
                target="_blank"
                onClick={(event) => {
                  if (!tg) return;
                  event.preventDefault();
                  tg.openLink(event.currentTarget.href);
                }}
              >
                📄 {file.name}
              </a>
            </Show>
            <Show when={props.admin}>
              <button class="danger" onClick={() => removeFile(file)}>
                Видалити файл
              </button>
            </Show>
          </figure>
        )}
      </For>

      <Show when={props.admin}>
        <hr />
        <Show
          when={editing()}
          fallback={<button onClick={() => setEditing(true)}>✏️ Редагувати</button>}
        >
          <h2>Текст: {INSTRUMENTS[props.instrument]}</h2>
          {/* For перестворює поле при зміні вкладки, щоб показати текст іншого інструмента. */}
          <For each={[props.instrument]}>
            {(instrument) => {
              let area!: HTMLTextAreaElement;
              return (
                <>
                  <textarea ref={(el) => (area = el)} rows={12} defaultValue={props.details.parts[instrument] ?? ''} />
                  <button class="primary" onClick={() => props.run(() => api.setText(id(), instrument, area.value))}>
                    Зберегти текст
                  </button>
                </>
              );
            }}
          </For>
          <label class="upload">
            📎 Додати фото, PDF або аудіо
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,audio/*"
              onChange={(e) => upload(e.currentTarget)}
            />
          </label>
          <h2>Про пісню</h2>
          <SongForm
            song={props.details.song}
            submit="Зберегти"
            onSave={(song) => props.run(() => api.update(id(), song))}
          />
          <button class="danger" onClick={removeSong}>
            Видалити пісню
          </button>
          <button onClick={() => setEditing(false)}>Готово</button>
        </Show>
      </Show>
    </>
  );
}
