import appConfig from '../../../app.json';

export const APP_INFO = {
  name: appConfig.expo.name,
  version: appConfig.expo.version,
  slug: appConfig.expo.slug,
  developer: 'Wendel Costa',
  copyrightYear: 2026,
  locale: 'pt-BR',
  currency: 'BRL',
  description: 'Organização financeira pessoal',
} as const;
