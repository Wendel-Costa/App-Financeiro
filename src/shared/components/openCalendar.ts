// Metro resolves the native module only on Android. Other platforms use their existing fields.
export const openCalendar: typeof import('./openCalendar.android').openCalendar = () => {
  throw new Error('O calendário nativo está disponível no Android.');
};
