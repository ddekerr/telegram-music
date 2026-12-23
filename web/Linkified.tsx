import { For } from 'solid-js';
import { tg } from './telegram.ts';

const URL_PATTERN = /(https?:\/\/[^\s<>"]+)/;

/** Текст, у якому посилання клікабельні. Без innerHTML, тож розмітка з тексту не виконується. */
export function Linkified(props: { text: string }) {
  return (
    <For each={props.text.split(URL_PATTERN)}>
      {(piece) =>
        /^https?:\/\//.test(piece) ? (
          <a
            href={piece}
            target="_blank"
            rel="noreferrer"
            onClick={(event) => {
              if (!tg) return; // у браузері посилання відкривається саме
              event.preventDefault();
              tg.openLink(piece);
            }}
          >
            {piece}
          </a>
        ) : (
          piece
        )
      }
    </For>
  );
}
