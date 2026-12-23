import { isInstrument, type Instrument } from '../shared/instruments.ts';

const KEY = 'instrument';

/** Остання обрана вкладка. Сховище може бути недоступним, тоді просто гітара. */
export function savedInstrument(): Instrument {
  try {
    const value = localStorage.getItem(KEY) ?? '';
    return isInstrument(value) ? value : 'guitar';
  } catch {
    return 'guitar';
  }
}

export function saveInstrument(value: Instrument): void {
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // не критично
  }
}
