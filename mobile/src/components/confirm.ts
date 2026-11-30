import { Alert, Platform } from 'react-native';

/** Pede confirmação antes de uma ação destrutiva (no navegador usa a caixa do próprio site). */
export function confirm(title: string, message: string, ok: string, onOk: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) onOk();
    return;
  }
  Alert.alert(title, message, [{ text: 'Cancelar', style: 'cancel' }, { text: ok, style: 'destructive', onPress: onOk }]);
}
