import { Image } from 'react-native';

import logo from '../../../assets/logo.png';
import { dimensions } from '../../theme';

type BrandLogoProps = {
  size?: number;
};

export function BrandLogo({ size = dimensions.logoSize }: BrandLogoProps) {
  return (
    <Image
      source={logo}
      accessibilityRole="image"
      accessibilityLabel="Logotipo do Financeiro: duas cédulas e um brilho"
      accessible
      resizeMode="contain"
      style={{
        width: size,
        height: size,
      }}
    />
  );
}
