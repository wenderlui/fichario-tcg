import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Row, T, useTheme } from '../components/ui';
import { BLOCK_NAME, TYPE_NAME } from '../core/models';
import { restore } from '../core/personalization';
import { useStore } from '../lib/store';
import { PrecisaConta } from '../components/PrecisaConta';

function VersionsConteudo() {
  const { data, change } = useStore();
  const { bg, surface, line, muted, top } = useTheme();
  const insets = useSafeAreaInsets();
  const list = data.history.map((v, i) => ({ v, i })).reverse();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ padding: 18, paddingTop: insets.top + 12, gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T size={22} weight="800">Versões anteriores</T>
        <Pressable accessibilityLabel="Fechar" onPress={() => router.back()}><Ionicons name="close-circle" size={30} color={muted} /></Pressable>
      </Row>
      <T size={13} muted>Cada vez que você aplica uma personalização, a versão anterior fica guardada aqui. As 10 mais recentes ficam salvas.</T>
      {!list.length && <T muted>Nenhuma versão guardada ainda.</T>}
      {list.map(({ v, i }) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: surface, borderWidth: 1, borderColor: line }}>
          <View style={{ flex: 1 }}>
            <T size={14} weight="800">{new Date(v.at).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</T>
            <Text style={{ color: muted, fontSize: 12.5 }}>Cor {TYPE_NAME[v.layout.theme]} · {v.layout.home.map((b) => BLOCK_NAME[b]).join(', ') || 'tela vazia'} · {v.smart.length} álbum(ns)</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => { change('Versão restaurada', (d) => restore(d, i)); router.back(); }}
            style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: top + '22' }}>
            <Text style={{ color: top, fontWeight: '800' }}>Restaurar</Text>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

/** Sem conta só dá para consultar cartas: esta tela salva no álbum, então pede para entrar. */
export default function Versions() {
  const { consulta } = useStore();
  return consulta ? <PrecisaConta titulo="Versões anteriores" texto="As versões da personalização ficam na sua conta." voltar /> : <VersionsConteudo />;
}
