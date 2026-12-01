// Tela para quem está sem conta: explica que sem conta só dá para consultar cartas
// e leva para entrar ou para a consulta de preços.
import { router } from 'expo-router';
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useStore } from '../lib/store';
import { Button, Card as Box, DexHeader, HeaderSub, HeaderTitle, T, useTheme } from './ui';

export function PrecisaConta({ titulo, texto, voltar }: { titulo: string; texto: string; voltar?: boolean }) {
  const { setGuest } = useStore();
  const { bg } = useTheme();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      <DexHeader>
        <HeaderTitle>{titulo}</HeaderTitle>
        <HeaderSub>Precisa de uma conta</HeaderSub>
      </DexHeader>
      <View style={{ padding: 18, gap: 12 }}>
        <Box style={{ gap: 10 }}>
          <T size={15}>{texto}</T>
          <T size={13} muted>Sem conta, você pode buscar qualquer carta e ver o preço na aba Preços.</T>
          <Button title="Entrar ou criar conta" icon="log-in-outline" onPress={() => { setGuest(false); router.push('/entrar'); }} />
          <Button kind="ghost" icon="search" title="Só consultar cartas" onPress={() => router.navigate('/precos')} />
          {voltar && <Button kind="ghost" title="Voltar" onPress={() => (router.canGoBack() ? router.back() : router.replace('/precos'))} />}
        </Box>
      </View>
    </ScrollView>
  );
}
