import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pokeball, useTheme } from '../../components/ui';
import { useStore } from '../../lib/store';
import { supabaseConfigured } from '../../lib/supabase';

const TABS = [
  { name: 'index', href: '/', label: 'Álbum', icon: 'grid' },
  { name: 'precos', href: '/precos', label: 'Preços', icon: 'trending-up' },
  { name: 'trocas', href: '/trocas', label: 'Trocas', icon: 'swap-horizontal' },
  { name: 'perfil', href: '/perfil', label: 'Perfil', icon: 'person-circle' },
] as const;

/** Barra de baixo com a Pokébola no meio para escanear. */
function TabBar({ state }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { top, surface, line, muted } = useTheme();
  const { consulta, setGuest } = useStore();
  const current = state.routes[state.index]?.name;
  // Sem conta: versão enxuta, só Preços, Escanear e Entrar.
  const left = consulta ? TABS.filter((t) => t.name === 'precos') : TABS.slice(0, 2);
  const right = consulta ? [] : TABS.slice(2);
  const item = (t: (typeof TABS)[number]) => {
    const on = current === t.name;
    return (
      <Pressable key={t.name} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}
        onPress={() => router.navigate(t.href)} style={{ flex: 1, alignItems: 'center', gap: 3, paddingTop: 6 }}>
        <Ionicons name={t.icon as any} size={22} color={on ? top : muted} />
        <Text numberOfLines={1} style={{ fontSize: 10.5, fontWeight: '800', color: on ? top : muted }}>{t.label}</Text>
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', backgroundColor: surface, borderTopWidth: 1, borderTopColor: line,
      paddingBottom: Math.max(insets.bottom, 10), paddingHorizontal: 4 }}>
      {left.map(item)}
      <Pressable accessibilityRole="button" accessibilityLabel="Escanear carta" onPress={() => router.push('/escanear')}
        style={{ flex: 1, alignItems: 'center', marginTop: -24, gap: 3 }}>
        <View style={{ shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6, borderRadius: 40 }}>
          <Pokeball size={62} />
        </View>
        <Text style={{ fontSize: 11, fontWeight: '800', color: muted }}>Escanear</Text>
      </Pressable>
      {right.map(item)}
      {consulta && (
        <Pressable accessibilityRole="button" accessibilityLabel="Entrar" onPress={() => { setGuest(false); router.push('/entrar'); }}
          style={{ flex: 1, alignItems: 'center', gap: 3, paddingTop: 6 }}>
          <Ionicons name="log-in-outline" size={22} color={muted} />
          <Text numberOfLines={1} style={{ fontSize: 10.5, fontWeight: '800', color: muted }}>Entrar</Text>
        </Pressable>
      )}
    </View>
  );
}

export default function TabsLayout() {
  const { ready, account, guest } = useStore();
  if (!ready) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator /></View>;
  if (supabaseConfigured && !account && !guest) return <Redirect href="/entrar" />;
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      {TABS.map((t) => <Tabs.Screen key={t.name} name={t.name} options={{ title: t.label }} />)}
    </Tabs>
  );
}
