// A carta: imagem oficial da TCGdex quando existe; senão, uma carta desenhada com a
// moldura amarela de TCG e o emblema do tipo (enquanto carrega ou para cartas fora do catálogo).
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, RARITY_NAME, RARITY_SYMBOL } from '../core/models';
import { cardImage } from '../core/tcgdex';
import { FIXED, TYPE_COLOR, TYPE_ICON, usePalette } from '../lib/theme';

const RATIO = 88 / 63;

export function DrawnCard({ card, width }: { card: Card; width: number }) {
  const full = card.rarity === 'IR' || card.rarity === 'SIR';
  const gold = card.rarity === 'HR';
  const tc = TYPE_COLOR[card.type];
  const frame = gold ? '#D9AE3E' : full ? '#CBD0DA' : FIXED.frameA;
  const ink = full ? '#fff' : '#1B1C22';
  return (
    <View style={{ width, height: width * RATIO, borderRadius: width * 0.06, backgroundColor: frame, padding: width * 0.055 }}>
      <View style={{ flex: 1, borderRadius: width * 0.04, backgroundColor: full ? tc : tc + '55', padding: width * 0.05, gap: width * 0.03 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text numberOfLines={1} style={{ flex: 1, color: ink, fontWeight: '900', fontSize: width * 0.1 }}>{card.name}</Text>
          <View style={{ width: width * 0.11, height: width * 0.11, borderRadius: width, backgroundColor: tc, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={TYPE_ICON[card.type] as any} size={width * 0.07} color="#fff" />
          </View>
        </View>
        <View style={{ height: width * 0.6, borderRadius: width * 0.02, borderWidth: full ? 0 : width * 0.016, borderColor: '#D9C389',
          backgroundColor: full ? 'rgba(255,255,255,0.18)' : tc + 'AA', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={TYPE_ICON[card.type] as any} size={width * 0.3} color="rgba(255,255,255,0.92)" />
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: ink, fontSize: width * 0.065, fontWeight: '700' }}>{card.number}</Text>
          {!card.partial && <Text style={{ color: ink, fontSize: width * 0.065, fontWeight: '700' }}>{RARITY_SYMBOL[card.rarity]}</Text>}
        </View>
      </View>
    </View>
  );
}

export function CardArt({ card, width, large }: { card: Card; width: number; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const uri = cardImage(card.image, large ? 'high' : 'low');
  const label = `${card.name}, ${card.number}${card.partial ? '' : ', ' + RARITY_NAME[card.rarity]}`;
  return (
    <View accessibilityLabel={label} style={{ width, height: width * RATIO, borderRadius: large ? 14 : 6, overflow: 'hidden',
      shadowColor: '#000', shadowOpacity: large ? 0.3 : 0.12, shadowRadius: large ? 12 : 2, shadowOffset: { width: 0, height: large ? 8 : 1 } }}>
      {/* A carta desenhada fica por baixo: aparece enquanto a imagem carrega ou se ela falhar. */}
      <DrawnCard card={card} width={width} />
      {uri && !failed && (
        <Image source={{ uri }} style={{ position: 'absolute', top: 0, left: 0, width, height: width * RATIO }} contentFit="contain" transition={150}
          onError={() => setFailed(true)} />
      )}
    </View>
  );
}

/** Bolso vazio do fichário (carta que falta). */
export function EmptyPocket({ card, width }: { card: Card; width: number }) {
  const p = usePalette();
  return (
    <View accessibilityLabel={`${card.name}, ${card.number}, falta`} style={{ width, height: width * RATIO, borderRadius: 7, borderWidth: 1.5,
      borderStyle: 'dashed', borderColor: p.muted + '99', padding: 6, alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={{ color: p.muted, fontSize: 10.5, fontWeight: '700' }}>{card.number}</Text>
      <Ionicons name="help-circle-outline" size={width * 0.3} color={p.muted + '66'} />
      <Text numberOfLines={2} style={{ color: p.muted, fontSize: 10, fontWeight: '700', textAlign: 'center' }}>{card.name}</Text>
    </View>
  );
}

/** Bolso: a carta (se tem), o bolso vazio (se falta) e os selos de quantidade, desejo e edição. */
export function Pocket({ card, width, qty, wished, editing, onPress }: {
  card: Card; width: number; qty: number; wished: boolean; editing: boolean; onPress: () => void;
}) {
  const p = usePalette();
  const owned = qty > 0;
  const inner = width - 6;
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      accessibilityLabel={editing ? (owned ? `Remover ${card.name}` : `Adicionar ${card.name}`) : `${card.name} ${card.number}${owned ? '' : ', falta'}`}
      style={({ pressed }) => ({ width, padding: 3, borderRadius: 9, backgroundColor: p.pocket, transform: [{ scale: pressed ? 0.97 : 1 }, { rotate: editing ? '-1deg' : '0deg' }] })}>
      {owned ? <CardArt card={card} width={inner} /> : <EmptyPocket card={card} width={inner} />}
      {qty > 1 && (
        <View style={{ position: 'absolute', top: -6, right: -6, minWidth: 24, height: 24, borderRadius: 12, backgroundColor: FIXED.ink, alignItems: 'center',
          justifyContent: 'center', paddingHorizontal: 5, borderWidth: 2, borderColor: p.bg }}>
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>×{qty}</Text>
        </View>
      )}
      {editing ? (
        <View style={{ position: 'absolute', top: -7, left: -7, width: 26, height: 26, borderRadius: 13, backgroundColor: owned ? FIXED.bad : FIXED.good,
          alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: p.bg }}>
          <Ionicons name={owned ? 'remove' : 'add'} size={16} color="#fff" />
        </View>
      ) : !owned && wished ? (
        <View style={{ position: 'absolute', top: -6, left: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: FIXED.gold, alignItems: 'center',
          justifyContent: 'center', borderWidth: 2, borderColor: p.bg }}>
          <Ionicons name="heart" size={12} color="#fff" />
        </View>
      ) : null}
    </Pressable>
  );
}
