import { render, screen } from '@testing-library/react-native';

import { AppText } from '../../src/shared/components/AppText';
import { colors, typography } from '../../src/theme';

describe('AppText', () => {
  it('deve renderizar texto com o estilo padrão', async () => {
    await render(<AppText testID="text">Financeiro</AppText>);

    expect(screen.getByText('Financeiro')).toBeOnTheScreen();

    expect(screen.getByTestId('text')).toHaveStyle({
      color: colors.text,
      fontSize: typography.body.fontSize,
    });
  });

  it('deve aplicar a variante tipográfica solicitada', async () => {
    await render(
      <AppText variant="title" testID="text">
        Gastos
      </AppText>,
    );

    expect(screen.getByTestId('text')).toHaveStyle({
      fontSize: typography.title.fontSize,
      fontWeight: typography.title.fontWeight,
    });
  });

  it('deve aplicar a cor correspondente ao tom solicitado', async () => {
    await render(
      <AppText tone="error" testID="text">
        Limite insuficiente
      </AppText>,
    );

    expect(screen.getByTestId('text')).toHaveStyle({
      color: colors.errorText,
    });
  });

  it('deve permitir estilos adicionais', async () => {
    await render(
      <AppText testID="text" style={{ textAlign: 'center' }}>
        Financeiro
      </AppText>,
    );

    expect(screen.getByTestId('text')).toHaveStyle({
      textAlign: 'center',
    });
  });
});
