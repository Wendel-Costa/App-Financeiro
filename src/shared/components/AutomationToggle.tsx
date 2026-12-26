import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { colors, spacing, dimensions } from '../../theme';
import { AppText } from './AppText';
const tips = {
  'Registro automático':
    'Registra este gasto no vencimento. Se estiver desligado, use Pagar na lista. No crédito, lança a compra na fatura e a quitação segue a opção de faturas. A reserva só separa dinheiro para fixos fora do crédito.',
  'Geração automática do salário':
    'Após configurar o saldo inicial, registra o salário no dia de recebimento. Desligada, você registra a entrada. Não altera reservas nem pagamentos.',
  'Pagamento automático de faturas':
    'Registra a quitação integral de faturas vencidas de todos os cartões, inclusive atrasadas. Desligada, você registra a quitação manualmente. Uma compra fixa no crédito entra na fatura e só sai do caixa na quitação.',
  'Considerar gastos fixos na virada do ciclo':
    'Separa do disponível os fixos pendentes que saem do caixa. Não gera pagamentos. Com a reserva e o registro individual ligados, o valor fica reservado até o pagamento. Só com a reserva ligada, use Pagar para registrar a saída. Só com o registro ligado, o saldo muda no vencimento. Com ambos desligados, muda quando você pagar.',
};
export function Toggle({
  label,
  value,
  onChange,
  disabled,
}: {
  label: keyof typeof tips;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled: boolean;
}) {
  const [info, setInfo] = useState(false);
  return (
    <>
      <View style={styles.toggle}>
        <AppText style={styles.toggleLabel}>{label}</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: info }}
          accessibilityLabel={'Sobre ' + label}
          onPress={() => setInfo(!info)}
          style={{ minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="information-circle-outline" color={colors.accent} size={22} />
        </Pressable>
        <Switch
          accessibilityLabel={label}
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          trackColor={{ false: colors.border, true: colors.accent }}
          thumbColor={colors.surface}
        />
      </View>
      {info ? (
        <AppText variant="caption" tone="secondary">
          {tips[label]} As opções são independentes. Nenhuma movimenta o banco.
        </AppText>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: dimensions.minimumTouchTarget,
  },
  toggleLabel: { flex: 1 },
});
