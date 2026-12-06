export const colors = {
  primary: '#A8D5BA',
  secondary: '#D8EBDD',
  accent: '#347A53',

  background: '#F6F8F5',
  surface: '#FFFFFF',

  text: '#26352D',
  textSecondary: '#52635A',
  textOnAccent: '#FFFFFF',

  border: '#E3EAE5',

  success: '#438A5E',
  warning: '#C68B35',
  error: '#C65454',

  successText: '#2F7047',
  warningText: '#805719',
  errorText: '#A43535',

  disabled: '#DFE5E1',
  disabledText: '#52635A',

  transparent: 'transparent',
} as const;

export const spacing = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  xxl: 28,
  full: 999,
} as const;

export const typography = {
  display: {
    fontSize: 36,
    lineHeight: 44,
    fontWeight: '700',
  },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  },
  heading: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: '600',
  },
  body: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
  },
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  caption: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '400',
  },
} as const;

export const dimensions = {
  minimumTouchTarget: 48,
  screenPadding: 24,
  contentMaxWidth: 600,
  logoSize: 104,
} as const;

export const opacity = {
  pressed: 0.8,
  disabled: 0.65,
} as const;

export const theme = {
  colors,
  spacing,
  radius,
  typography,
  dimensions,
  opacity,
} as const;

export type AppTheme = typeof theme;
