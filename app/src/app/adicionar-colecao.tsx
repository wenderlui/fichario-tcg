import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Row, T, useTheme } from '../components/ui';
import { follow } from '../core/collection';
import { collectible } from '../core/models';
import { fold } from '../core/text';
import { useStore } from '../lib/store';
import { PrecisaConta } from '../components/PrecisaConta';

function AddSetConteudo() {
  const { catalogSets, loadSets, change, data } = useStore();
  const { bg, surface, line, sunk, text, muted, top } = useTheme();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!catalogSets.length) loadSets().then(setError); }, [catalogSets.length, loadSets]);
  const list = useMemo(() => (q ? catalogSets.filter((s) => fold(`${s.name} ${s.id} ${s.code ?? ''}`).includes(fold(q))) : catalogSets), [catalogSets, q]);
  return (
    <View style={{ flex: 1, backgroundColor: bg, paddingTop: insets.top + 12 }}>
      <Row style={{ justifyContent: 'space-between', paddingHorizontal: 18 }}>
        <T size={22} weight="800">Adicionar coleção</T>
        <Pressable accessibilityLabel="Fechar" onPress={() => router.back()}><Ionicons name="close-circle" size={30} color={muted} /></Pressable>
      </Row>
      <TextInput value={q} onChangeText={setQ} placeholder="Buscar coleção (ex.: 151, Base Set)" placeholderTextColor={muted} accessibilityLabel="Buscar coleção"
        style={{ margin: 18, marginBottom: 8, backgroundColor: sunk, borderRadius: 14, padding: 12, color: text, fontSize: 15 }} />
      {error && <T muted style={{ marginHorizontal: 18 }}>{error}</T>}
      {!catalogSets.length && !error ? <ActivityIndicator style={{ padding: 30 }} /> : (
        <FlatList data={list} keyExtractor={(s) => s.id} contentContainerStyle={{ padding: 18, gap: 8, paddingBottom: insets.bottom + 30 }}
          renderItem={({ item: s }) => {
            const has = data.followedSets.includes(s.id);
            return (
              <Pressable accessibilityRole="button" disabled={has} onPress={() => { change(`${s.name} adicionada`, (d) => follow(d, s), false); router.back(); }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: surface, borderWidth: 1, borderColor: line, opacity: has ? 0.5 : 1 }}>
                <View style={{ flex: 1 }}>
                  <T size={15} weight="800">{s.name}</T>
                  <Text style={{ color: muted, fontSize: 12.5 }}>{s.id} · {collectible(s) ?? '?'} cartas</Text>
                </View>
                {has ? <Ionicons name="checkmark-circle" size={22} color={top} /> : <Ionicons name="add-circle-outline" size={22} color={top} />}
              </Pressable>
            );
          }} />
      )}
    </View>
  );
}

/** Sem conta só dá para consultar cartas: esta tela salva no álbum, então pede para entrar. */
export default function AddSet() {
  const { consulta } = useStore();
  return consulta ? <PrecisaConta titulo="Seguir uma coleção" texto="As coleções que você segue ficam no seu álbum, que precisa de uma conta." voltar /> : <AddSetConteudo />;
}
