// Uma coleção aberta como fichário. Em "Editar", um toque tira (−) ou põe (+) a carta.
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { Binder } from '../../components/Binder';
import { confirm } from '../../components/confirm';
import { BackButton, DexHeader, HeaderSub, HeaderTitle, HPBar, Row, Segmented, T, useTheme } from '../../components/ui';
import * as C from '../../core/collection';
import { Card, CardSet, collectible } from '../../core/models';
import { money, numberLess } from '../../core/text';
import { useStore } from '../../lib/store';
import { PrecisaConta } from '../../components/PrecisaConta';

type Filter = 'all' | 'have' | 'miss';

function SetBinderConteudo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, change, loadSet, catalogSets } = useStore();
  const { bg, muted, top } = useTheme();
  const [cards, setCards] = useState<Card[]>([]);
  const [set, setSet] = useState<CardSet | null>(C.setById(data, id) ?? catalogSets.find((s) => s.id === id) ?? null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let alive = true;
    loadSet(id).then((r) => { if (!alive) return; setCards(r.cards); if (r.set) setSet(r.set); setError(r.error); setLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const visible = useMemo(() => {
    const ids = new Set(cards.map((c) => c.id));
    // Cartas que o usuário tem e que ainda não vieram do catálogo.
    const extra = Object.keys(data.owned).map((cid) => C.cardById(data, cid)!).filter((c) => c && c.setId === id && !ids.has(c.id));
    const all = [...cards.map((c) => C.cardById(data, c.id) ?? c), ...extra].sort((a, b) => numberLess(a.number, b.number));
    return filter === 'have' ? all.filter((c) => data.owned[c.id]) : filter === 'miss' ? all.filter((c) => !data.owned[c.id]) : all;
  }, [cards, data, filter, id]);

  const have = C.ownedInSet(data, id);
  const total = set ? collectible(set) : null;

  const onPocket = (c: Card) => {
    if (!editing) { router.push({ pathname: '/carta/[id]', params: { id: c.id } }); return; }
    if (data.owned[c.id]) change(`${c.name} removida`, (d) => C.removeCard(d, c.id));
    else if (c.partial) router.push({ pathname: '/carta/[id]', params: { id: c.id } }); // precisa do detalhe (preço, raridade) antes
    else change(`${c.name} adicionada`, (d) => C.addCard(d, c, set));
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      <DexHeader lens={false} left={<BackButton />} right={
        <Pressable accessibilityRole="button" onPress={() => setEditing(!editing)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.18)' }}>
          <Text style={{ color: '#fff', fontWeight: '800' }}>{editing ? 'Concluir' : 'Editar'}</Text>
        </Pressable>}>
        <HeaderTitle>{set?.name ?? id}</HeaderTitle>
        <HeaderSub>{set?.custom ? 'Criada por você a partir do scan · não verificada' : `${set?.code ?? ''} · ${set?.year ?? ''} · ${total ?? '?'} cartas`}</HeaderSub>
        <View style={{ backgroundColor: 'rgba(0,0,0,0.18)', borderRadius: 14, padding: 12, gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>{set?.custom ? `${have} cartas` : `${have}/${total ?? '?'} capturadas`}</Text>
            <Text style={{ color: '#fff', fontWeight: '800' }}>{money.usd(C.setValue(data, id))}</Text>
          </Row>
          {total ? <HPBar progress={have / total} /> : null}
        </View>
      </DexHeader>
      <View style={{ padding: 18, gap: 12 }}>
        <Segmented options={[['all', 'Todas'], ['have', 'Tenho'], ['miss', 'Faltam']]} value={filter} onChange={setFilter} />
        {editing && (
          <Row style={{ justifyContent: 'space-between', backgroundColor: top + '1F', borderRadius: 14, padding: 12 }}>
            <T size={13} weight="700" style={{ flex: 1 }}>Toque em − para tirar e em + para pôr.</T>
            {have > 0 && <Pressable accessibilityRole="button" onPress={() => confirm('Esvaziar esta coleção?', 'Todas as cartas desta coleção saem do álbum. A coleção continua na lista.', 'Esvaziar',
              () => change('Coleção esvaziada', (d) => C.clearSet(d, id)))}><Text style={{ color: top, fontWeight: '800' }}>Esvaziar</Text></Pressable>}
          </Row>
        )}
        {error && <T size={13} muted>{error}</T>}
        {loading ? <ActivityIndicator style={{ padding: 30 }} /> : <Binder cards={visible} editing={editing} onPocket={onPocket} />}
        <Text style={{ color: muted, fontSize: 12, textAlign: 'center' }}>
          {set?.custom ? 'Estas cartas ainda não têm preço. Quando você escanear de novo, o app procura a carta no catálogo.' : 'Cartas e imagens: TCGdex.'}
        </Text>
      </View>
    </ScrollView>
  );
}

/** Sem conta só dá para consultar cartas: esta tela salva no álbum, então pede para entrar. */
export default function SetBinder() {
  const { consulta } = useStore();
  return consulta ? <PrecisaConta titulo="Fichário da coleção" texto="O fichário mostra as cartas que você tem e as que faltam. Para isso, precisa de uma conta." voltar /> : <SetBinderConteudo />;
}
