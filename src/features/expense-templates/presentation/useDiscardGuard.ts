import { usePreventRemove } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert } from 'react-native';

export function useDiscardGuard(dirty: boolean, busy: boolean) {
  const [leaving, setLeaving] = useState(false);
  const confirming = useRef(false);
  const disable = usePreventRemove(!leaving && (dirty || busy), ({ repeat }) => {
    if (busy || confirming.current) return;
    confirming.current = true;
    Alert.alert(
      'Alterações não salvas',
      'Deseja sair sem salvar?',
      [
        {
          text: 'Continuar',
          style: 'cancel',
          onPress: () => {
            confirming.current = false;
          },
        },
        {
          text: 'Sair',
          style: 'destructive',
          onPress: () => {
            confirming.current = false;
            setLeaving(true);
            repeat();
          },
        },
      ],
      { cancelable: false },
    );
  });
  return {
    leaving,
    allowExit: () => {
      setLeaving(true);
      disable();
    },
  };
}
