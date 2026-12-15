// Buscar qualquer carta e ver o preço de mercado (com fonte e data) e onde comprar.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { CardArt } from '../../components/CardArt';
import { DexHeader, HeaderSub, HeaderTitle, Row, T, useTheme } from '../../components/ui';
import { gradeName, separarNota } from '../../core/grades';
import { Card, CardSet, RARITY_NAME } from '../../core/models';
import { headlineUSD } from '../../core/pricing';
import { money } from '../../core/text';
import { useStore } from '../../lib/store';

const SUGGESTIONS = ['Charizard ex', 'Pikachu', 'Umbreon ex', 'Mew ex', 'Charizard 4/102', 'Charizard ex 199 Pristine 10'];

export default function Prices() {
  const { tcg, remember, data, change } = useStore();
  const { bg, surface, line, muted } = useTheme();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ card: Card; set: CardSet }[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [nota, setNota] = useState<string | null>(null);

  async function search(text = q) {
    const t = text.trim();
    if (t.length < 2) { setMsg('Digite pelo menos 2 letras.'); return; }
    setQ(t); setBusy(true); setMsg(null); setNota(separarNota(t).nota);
    try {
      const r = await tcg.search(t, 12);
      for (const x of r) remember(x.card, x.set);
      setResults(r);
      if (tcg.stale && r.length) setMsg(`Sem conexão com a TCGdex agora: mostrando os preços salvos em ${new Date(tcg.stale.at).toLocaleDateString('pt-BR')}.`);
      if (!r.length) setMsg(`Não achei cartas com “${t}”. Use o nome em inglês (ex.: Charizard, Pikachu).`);
    } catch { setResults([]); setMsg('Não consegui buscar agora. Confira a internet e tente de novo.'); }
    setBusy(false);
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <DexHeader>
        <HeaderTitle>Preços</HeaderTitle>
        <HeaderSub>Busque qualquer carta e veja quanto vale</HeaderSub>
        <Row style={{ backgroundColor: '#fff', borderRadius: 16, paddingLeft: 12, padding: 6 }}>
          <Ionicons name="search" size={18} color="#5F6677" />
          <TextInput value={q} onChangeText={setQ} onSubmitEditing={() => search()} returnKeyType="search" autoCorrect={false} autoCapitalize="none"
            placeholder="Ex.: Charizard ex 199 ou ... PSA 10" placeholderTextColor="#8A90A0" accessibilityLabel="Buscar carta"
            style={{ flex: 1, minWidth: 0, fontSize: 15, color: '#1A1C24', paddingVertical: 8 }} />
          <Pressable accessibilityRole="button" onPress={() => search()} style={{ backgroundColor: '#16171C', borderRadius: 11, paddingHorizontal: 12, paddingVertical: 9 }}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>Buscar</Text>
          </Pressable>
        </Row>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {SUGGESTIONS.map((s) => (
            <Pressable key={s} onPress={() => search(s)} style={{ backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99 }}>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{s}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </DexHeader>
      <View style={{ padding: 18, gap: 10 }}>
        {busy && <ActivityIndicator style={{ padding: 24 }} />}
        {!busy && !!nota && results.length > 0 && <T size={14} weight="700">Graduação: {gradeName(nota)}. Toque na carta para ver o valor dela; na lista, o preço é sem graduação.</T>}
        {msg && <T muted size={14}>{msg}</T>}
        {!busy && results.map(({ card, set }) => {
          const p = headlineUSD(card);
          return (
            <Pressable key={card.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/carta/[id]', params: { id: card.id, ...(nota ? { nota } : {}) } })}
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 10, borderRadius: 16, backgroundColor: surface, borderWidth: 1, borderColor: line }}>
              <CardArt card={card} width={48} />
              <View style={{ flex: 1 }}>
                <T size={15} weight="800">{card.name}</T>
                <Text style={{ color: muted, fontSize: 12.5, fontWeight: '600' }}>{set.name} · {card.number} · {RARITY_NAME[card.rarity]}</Text>
                {data.owned[card.id] && <Text style={{ color: muted, fontSize: 12, fontWeight: '700' }}>Você tem ×{data.owned[card.id].quantity}</Text>}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T size={14} weight="800">{p != null ? money.usd(p) : 'Sem preço'}</T>
                {p != null && data.settings.showBRL && <T size={11} muted>≈ {money.brl(p * data.settings.usdToBRL)}</T>}
              </View>
            </Pressable>
          );
        })}
        {!busy && !results.length && !msg && <T muted size={13}>Os preços são em dólar (US$), do mercado dos EUA (TCGplayer). Toque numa carta para ver o preço por estado, graduação e as lojas.</T>}
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: data.settings.showBRL }} accessibilityLabel="Mostrar também em reais"
          onPress={() => change(null, (d) => ({ ...d, settings: { ...d.settings, showBRL: !d.settings.showBRL } }), false, { semConta: true })}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingVertical: 6 }}>
          <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 2, borderColor: muted, backgroundColor: data.settings.showBRL ? muted : 'transparent' }} />
          <T size={13} weight="700">Mostrar também em reais (R$) e lojas do Brasil</T>
        </Pressable>
      </View>
    </ScrollView>
  );
}

