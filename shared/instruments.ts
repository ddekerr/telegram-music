export const INSTRUMENTS = {
  guitar: '🎸 Гітара',
  bass: '🎸 Бас',
  vocal: '🎤 Вокал',
  drums: '🥁 Барабани',
  keys: '🎹 Клавіші',
} as const;

export type Instrument = keyof typeof INSTRUMENTS;

export const isInstrument = (value: string): value is Instrument =>
  Object.hasOwn(INSTRUMENTS, value);
