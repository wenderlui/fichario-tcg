import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastBar } from '../components/ui';
import { StoreProvider } from '../lib/store';
import { usePalette } from '../lib/theme';

function Shell() {
  const p = usePalette();
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="carta/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="personalizar" options={{ presentation: 'modal' }} />
        <Stack.Screen name="adicionar-colecao" options={{ presentation: 'modal' }} />
        <Stack.Screen name="versoes" options={{ presentation: 'modal' }} />
        <Stack.Screen name="pedir/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="bot" options={{ presentation: 'modal' }} />
        <Stack.Screen name="galera/[username]" />
        <Stack.Screen name="desejos" />
        <Stack.Screen name="escanear" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="entrar" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
      </Stack>
      <ToastBar />
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
