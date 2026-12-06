import { render, screen } from '@testing-library/react-native';

import { AppCard } from '../../src/shared/components/AppCard';
import { AppText } from '../../src/shared/components/AppText';
import { colors } from '../../src/theme';

describe('AppCard', () => {
  it('deve renderizar seu conteúdo', async () => {
    await render(
      <AppCard>
        <AppText>Saldo disponível</AppText>
      </AppCard>,
    );

    expect(screen.getByText('Saldo disponível')).toBeOnTheScreen();
  });

  it('deve utilizar o fundo padrão', async () => {
    await render(
      <AppCard testID="card">
        <AppText>Informações</AppText>
      </AppCard>,
    );

    expect(screen.getByTestId('card')).toHaveStyle({
      backgroundColor: colors.surface,
    });
  });

  it('deve utilizar a aparência de destaque quando solicitada', async () => {
    await render(
      <AppCard variant="highlight" testID="card">
        <AppText>Saldo disponível</AppText>
      </AppCard>,
    );

    expect(screen.getByTestId('card')).toHaveStyle({
      backgroundColor: colors.secondary,
      borderColor: colors.primary,
    });
  });
});
