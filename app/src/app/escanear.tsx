// Escanear: foto pela câmera ou da galeria, o Claude lê a carta e o app acha na TCGdex.
// Modo lote: cada leitura entra numa fila e todas são salvas de uma vez.
import Ionicons from '@expo/vector-icons/Ionicons';
import { SaveFormat, ImageManipulator } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CardArt } from '../components/CardArt';
import { Button, Chip, Energy, Pokeball, Row, T, Tag, useTheme } from '../components/ui';
import { ClaudeError } from '../core/claude';
import * as C from '../core/collection';
import { Grade, gradeName } from '../core/grades';
import { Card, CardSet, ENERGY_TYPES, RARITY_NAME, TYPE_NAME } from '../core/models';
import { headlineUSD } from '../core/pricing';
import { ScanOutcome } from '../core/scan';
import { money } from '../core/text';
import { useStore } from '../lib/store';
import { FIXED } from '../lib/theme';

/** Reduz para no máximo 1.000 px de largura (o texto da carta continua legível e a foto custa menos crédito) e devolve o JPEG em base64. */
async function prepare(uri: string, width: number): Promise<string | null> {
  try {
    const ctx = ImageManipulator.manipulate(uri);
    if (width > 1000) ctx.resize({ width: 1000 });
    const img = await ctx.renderAsync();
    const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.82, base64: true });
    return out.base64 ?? null;
  } catch {
    return null;
  }
}

export default function Scanner() {
  const { identify, change, claudeKey, saveClaudeKey, data, show, consulta, setGuest } = useStore();
  const [keyInput, setKeyInput] = useState('');
  const { surface, text, muted, top } = useTheme();
  const insets = useSafeAreaInsets();
  const [photo, setPhoto] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [batch, setBatch] = useState(false);
  const [queue, setQueue] = useState<{ card: Card; set: CardSet; grade: Grade }[]>([]);
  const [draft, setDraft] = useState<Extract<ScanOutcome, { kind: 'unknown' }>['draft'] | null>(null);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  async function pick(source: 'camera' | 'library') {
    setError(null); setOutcome(null);
    if (!claudeKey) { setError('Para escanear, cole a sua chave do Claude acima.'); return; }
    // No navegador, a câmera/galeria só abre se for chamada direto do toque: esperar a permissão antes
    // faz o navegador bloquear (era por isso que nada abria). Lá, o próprio navegador pede a permissão.
    if (Platform.OS !== 'web') {
      const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) { setError(source === 'camera' ? 'Libere a câmera nas configurações do aparelho para escanear.' : 'Libere o acesso às fotos nas configurações do aparelho.'); return; }
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9, allowsEditing: false };
    let res: ImagePicker.ImagePickerResult;
    try {
      res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    } catch {
      setError(source === 'camera' ? 'Não consegui abrir a câmera. Tente a galeria.' : 'Não consegui abrir a galeria.');
      return;
    }
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    setPhoto(asset.uri); setReading(true);
    try {
      const b64 = await prepare(asset.uri, asset.width);
      if (!b64) { setError('Não consegui ler esta imagem.'); return; }
      const o = await identify(b64);
      if (batch && o.kind === 'found') { setQueue((q) => [...q, { card: o.card, set: o.set, grade: o.grade }]); show(`${o.card.name}${o.grade !== 'none' ? ` ${gradeName(o.grade)}` : ''} entrou na fila`); }
      else if (batch && o.kind === 'unknown') setError('Esta carta está fora do catálogo. Saia do modo lote para criar a coleção.');
      else setOutcome(o);
    } catch (e) {
      setError(e instanceof ClaudeError ? e.message : 'Não consegui ler a carta agora. Confira a internet e tente de novo.');
    } finally {
      setReading(false);
    }
  }

  const reset = () => { setOutcome(null); setPhoto(null); setError(null); };

  if (draft) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: surface }} contentContainerStyle={{ padding: 18, paddingTop: insets.top + 16, gap: 12 }}>
        <T size={24} weight="800">Criar coleção personalizada</T>
        <T muted size={13.5}>Esta carta não está no catálogo. Confira o que a IA leu e corrija se precisar. A coleção fica marcada como “não verificada”.</T>
        {([['setName', 'Nome da coleção'], ['name', 'Carta'], ['number', 'Número']] as const).map(([k, label]) => (
          <View key={k} style={{ gap: 6 }}>
            <T size={12.5} muted weight="800">{label}</T>
            <TextInput value={draft[k]} onChangeText={(v) => setDraft({ ...draft, [k]: v })} accessibilityLabel={label}
              style={{ borderRadius: 14, padding: 12, fontSize: 15, color: text, backgroundColor: muted + '22' }} />
          </View>
        ))}
        <T size={12.5} muted weight="800">Tipo</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {ENERGY_TYPES.map((t) => <Chip key={t} label={TYPE_NAME[t]} on={draft.type === t} onPress={() => setDraft({ ...draft, type: t })} />)}
        </View>
        <Row style={{ marginTop: 10 }}>
          <Button kind="ghost" title="Cancelar" onPress={() => setDraft(null)} style={{ flex: 1 }} />
          <Button title="Criar e adicionar" disabled={!draft.name.trim()} style={{ flex: 1 }} onPress={() => {
            change(`Coleção “${draft.setName}” criada`, (d) => C.addCustomCard(d, draft).data);
            setDraft(null); reset();
          }} />
        </Row>
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#07080B' }}>
      <Row style={{ justifyContent: 'space-between', paddingTop: insets.top + 10, paddingHorizontal: 18 }}>
        <Pressable accessibilityRole="button" onPress={close} style={{ backgroundColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 99 }}>
          <Text style={{ color: '#fff', fontWeight: '800' }}>Fechar</Text>
        </Pressable>
        {consulta ? (
          <Pressable accessibilityRole="button" onPress={() => { setGuest(false); router.push('/entrar'); }}
            style={{ backgroundColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 99 }}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>Entrar para salvar</Text>
          </Pressable>
        ) : <Pressable accessibilityRole="button" accessibilityState={{ selected: batch }} onPress={() => setBatch(!batch)}
          style={{ backgroundColor: batch ? '#fff' : 'rgba(255,255,255,0.14)', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 99 }}>
          <Text style={{ color: batch ? '#07080B' : '#fff', fontWeight: '800' }}>{batch ? `Lote · ${queue.length}` : 'Modo lote'}</Text>
        </Pressable>}
      </Row>
      {batch && queue.length > 0 && (
        <ScrollView horizontal style={{ flexGrow: 0, marginTop: 10 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 6 }}>
          {queue.map((x, i) => <CardArt key={i} card={x.card} width={40} />)}
        </ScrollView>
      )}

      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        {photo && <Image source={{ uri: photo }} resizeMode="contain" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.75 }} />}
        <View style={{ width: 230, height: 230 * 88 / 63, borderWidth: 4, borderRadius: 14, borderColor: reading ? '#FFD43B' : outcome?.kind === 'found' ? '#51CF66' : '#fff', borderStyle: 'dashed' }} />
        {!claudeKey && !reading && !photo && (
          <View style={{ position: 'absolute', left: 16, right: 16, backgroundColor: surface, borderRadius: 20, padding: 16, gap: 10 }}>
            <T size={16} weight="800">Para escanear, use a sua chave do Claude</T>
            <T size={13} muted>O Claude lê a foto e acha a carta. A chave é sua, fica só neste aparelho e cada foto custa poucos centavos. Crie em console.anthropic.com › API Keys.</T>
            <TextInput value={keyInput} onChangeText={setKeyInput} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="sk-ant-…" placeholderTextColor={muted}
              accessibilityLabel="Chave do Claude para escanear" style={{ borderRadius: 12, padding: 12, fontSize: 15, color: text, backgroundColor: muted + '22' }} />
            <Button title="Salvar chave" disabled={!keyInput.trim().startsWith('sk-ant-')} onPress={async () => { await saveClaudeKey(keyInput.trim()); setKeyInput(''); show('Chave salva neste aparelho'); }} />
            <Button kind="ghost" icon="search" title="Sem chave? Buscar pelo nome" onPress={() => router.navigate('/precos')} />
          </View>
        )}
        {reading && <View style={{ position: 'absolute', alignItems: 'center', gap: 10 }}><ActivityIndicator color="#fff" size="large" /><Text style={{ color: '#fff', fontWeight: '800' }}>O Claude está lendo a carta…</Text></View>}
        {!reading && !outcome && (
          <Text style={{ position: 'absolute', bottom: 18, left: 24, right: 24, color: 'rgba(255,255,255,0.9)', fontWeight: '700', textAlign: 'center' }}>
            {error ?? (batch ? 'Toque na Pokébola para fotografar uma carta por vez. Cada leitura entra na fila.' : 'Toque na Pokébola para abrir a câmera e fotografe a carta inteira, sem reflexo. Ou escolha uma foto da Galeria.')}
          </Text>
        )}
        {outcome && !batch && (
          <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12, backgroundColor: surface, borderRadius: 22, padding: 14, gap: 10 }}>
            {outcome.kind === 'found' && (
              <>
                <Row style={{ gap: 12 }}>
                  <CardArt card={outcome.card} width={64} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: FIXED.good, fontWeight: '800' }}>Carta capturada!{outcome.confidence ? ` · ${Math.round(outcome.confidence * 100)}%` : ''}</Text>
                    <Row style={{ gap: 6 }}><T size={16} weight="800">{outcome.card.name}</T><Energy type={outcome.card.type} size={18} /></Row>
                    <T size={12.5} muted>{outcome.set.code ?? outcome.set.name} {outcome.card.number} · {RARITY_NAME[outcome.card.rarity]}</T>
                    <T size={14} weight="800">{headlineUSD(outcome.card) != null ? money.usd(headlineUSD(outcome.card)!) : 'Sem preço'}{outcome.grade !== 'none' ? ' sem graduação' : ''}</T>
                    {outcome.grade !== 'none' && <Row style={{ gap: 6 }}><Tag text={gradeName(outcome.grade)} color={FIXED.gold} /></Row>}
                  </View>
                </Row>
                {outcome.isNewSet && !consulta && (
                  <View style={{ backgroundColor: top + '1F', borderRadius: 12, padding: 10, flexDirection: 'row', gap: 6 }}>
                    <Ionicons name="sparkles" size={15} color={top} />
                    <T size={13} weight="700" style={{ flex: 1 }}>Coleção nova! {outcome.set.name} ainda não está no seu fichário. Ela será criada agora.</T>
                  </View>
                )}
                {consulta ? (
                  <Row>
                    <Button kind="ghost" title="Outra carta" style={{ flex: 1 }} onPress={reset} />
                    <Button style={{ flex: 1 }} title="Ver preços" onPress={() => { const { card: { id }, grade } = outcome; reset(); router.push({ pathname: '/carta/[id]', params: { id, ...(grade !== 'none' ? { nota: grade } : {}) } }); }} />
                  </Row>
                ) : outcome.grade !== 'none' ? (
                  // Graduada: abre a carta já com a nota lida, para ver o valor dela e salvar.
                  <Row>
                    <Button kind="ghost" title="Não é esta" style={{ flex: 1 }} onPress={reset} />
                    <Button style={{ flex: 1 }} title="Ver valor e salvar" onPress={() => { const { card: { id }, grade } = outcome; reset(); router.push({ pathname: '/carta/[id]', params: { id, nota: grade } }); }} />
                  </Row>
                ) : (
                  <Row>
                    <Button kind="ghost" title="Não é esta" style={{ flex: 1 }} onPress={reset} />
                    <Button style={{ flex: 1 }} title={outcome.isNewSet ? 'Criar coleção' : data.owned[outcome.card.id] ? 'Somar +1' : 'Adicionar'} onPress={() => {
                      const o = outcome; change(`${o.card.name} entrou no álbum`, (d) => C.addCard(d, o.card, o.set)); reset();
                    }} />
                  </Row>
                )}
              </>
            )}
            {outcome.kind === 'unknown' && (
              <>
                <Text style={{ color: FIXED.gold, fontWeight: '800' }}>Fora do catálogo</Text>
                <T size={16} weight="800">{outcome.draft.name || 'Carta'}</T>
                <T size={12.5} muted>{outcome.draft.note}</T>
                <Row style={{ gap: 6 }}><Tag text="não verificada" color={FIXED.gold} /><T size={12.5} weight="700">Coleção: {outcome.draft.setName}</T></Row>
                <Row>
                  <Button kind="ghost" title="Tentar de novo" style={{ flex: 1 }} onPress={reset} />
                  {!consulta && <Button title="Criar coleção" style={{ flex: 1 }} onPress={() => setDraft(outcome.draft)} />}
                </Row>
              </>
            )}
            {outcome.kind === 'not_card' && (
              <>
                <T weight="800">Não achei uma carta Pokémon nesta foto. Tente de novo com a carta inteira e boa luz.</T>
                <Button kind="ghost" title="Ok" onPress={reset} />
              </>
            )}
          </View>
        )}
      </View>

      <Row style={{ justifyContent: 'space-between', paddingHorizontal: 30, paddingTop: 16, paddingBottom: insets.bottom + 24 }}>
        <Pressable accessibilityRole="button" onPress={() => pick('library')} style={{ alignItems: 'center', gap: 4, width: 70 }}>
          <Ionicons name="images" size={24} color="#fff" /><Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>Galeria</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Tirar foto da carta" disabled={reading} onPress={() => pick('camera')}
          style={{ padding: 5, borderRadius: 50, borderWidth: 3, borderColor: '#fff', opacity: reading ? 0.6 : 1 }}>
          <Pokeball size={68} />
        </Pressable>
        <View style={{ width: 70, alignItems: 'center' }}>
          {batch && (
            <Pressable accessibilityRole="button" disabled={!queue.length} onPress={() => {
              const items = queue;
              change(`${items.length} cartas adicionadas ao álbum`, (d) => items.reduce((acc, x) => C.addCard(acc, x.card, x.set, { grade: x.grade }), d));
              setQueue([]); setBatch(false);
            }} style={{ alignItems: 'center', gap: 4, opacity: queue.length ? 1 : 0.4 }}>
              <Ionicons name="albums" size={24} color="#fff" /><Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>Salvar {queue.length}</Text>
            </Pressable>
          )}
        </View>
      </Row>
    </View>
  );
}
