import { fireEvent, render, screen } from '@testing-library/react-native';

import { AppButton } from '../../src/shared/components/AppButton';

describe('AppButton', () => {
  it('deve apresentar o texto e a função de acessibilidade', async () => {
    await render(<AppButton title="Salvar" onPress={jest.fn()} />);

    expect(screen.getByRole('button', { name: 'Salvar' })).toBeOnTheScreen();
  });

  it('deve executar a ação ao ser pressionado', async () => {
    const onPress = jest.fn();

    await render(<AppButton title="Salvar" onPress={onPress} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('não deve executar ações quando estiver desabilitado', async () => {
    const onPress = jest.fn();

    await render(<AppButton title="Salvar" onPress={onPress} disabled />);

    const button = screen.getByRole('button', {
      name: 'Salvar',
    });

    expect(button).toBeDisabled();

    await fireEvent.press(button);

    expect(onPress).not.toHaveBeenCalled();
  });

  it('deve permitir a utilização da variante secundária', async () => {
    const onPress = jest.fn();

    await render(<AppButton title="Cancelar" variant="secondary" onPress={onPress} />);

    await fireEvent.press(
      screen.getByRole('button', {
        name: 'Cancelar',
      }),
    );

    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
