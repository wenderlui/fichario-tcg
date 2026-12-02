// Logo da coleção (TCGdex). Sem logo, ou se a imagem não carregar, mostra um selo com a sigla.
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { CardSet } from '../core/models';
import { usePalette } from '../lib/theme';

const CORES = ['#E3350D', '#2C72D6', '#3FA129', '#F7C531', '#8E5CC2', '#E66B2E', '#1BA7A0', '#C2497E'];
const sigla = (s: CardSet) => (s.code || s.name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 4) || s.id).toUpperCase();

export function SetLogo({ set, width = 72, height = 40 }: { set: CardSet; width?: number; height?: number }) {
  const p = usePalette();
  const [falhou, setFalhou] = useState(false);
  if (set.logo && !falhou) {
    return (
      <Image accessibilityLabel={`Logo da coleção ${set.name}`} source={{ uri: set.logo }} style={{ width, height }} contentFit="contain"
        transition={120} onError={() => setFalhou(true)} />
    );
  }
  const cor = CORES[[...set.id].reduce((a, c) => a + c.charCodeAt(0), 0) % CORES.length];
  return (
    <View accessibilityLabel={`Coleção ${set.name}`} style={{ width, height, borderRadius: 10, backgroundColor: cor + '22', borderWidth: 1.5, borderColor: cor, alignItems: 'center', justifyContent: 'center' }}>
      <Text numberOfLines={1} style={{ color: p.text, fontWeight: '900', fontSize: Math.min(15, height * 0.38) }}>{sigla(set)}</Text>
    </View>
  );
}
