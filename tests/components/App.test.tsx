import { render, screen } from '@testing-library/react-native';

import App from '../../App';
import appConfig from '../../app.json';

describe('App', () => {
  it('deve exibir o nome do aplicativo', async () => {
    await render(<App />);

    expect(screen.getByText('Financeiro')).toBeOnTheScreen();
  });

  it('deve exibir o subtítulo do aplicativo', async () => {
    await render(<App />);

    expect(screen.getByText('Organização financeira pessoal')).toBeOnTheScreen();
  });

  it('deve exibir o símbolo da identidade visual', async () => {
    await render(<App />);

    expect(screen.getByText('$')).toBeOnTheScreen();
  });

  it('deve exibir a versão definida na configuração do Expo', async () => {
    await render(<App />);

    const expectedVersion = `Versão ${appConfig.expo.version}`;

    expect(screen.getByText(expectedVersion)).toBeOnTheScreen();
  });
});
