import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, Share, Switch, Text, TextInput, View } from 'react-native';
import { confirm } from '../../components/confirm';
import { Chip, DexHeader, HeaderSub, HeaderTitle, Row, SyncPill, T, useTheme } from '../../components/ui';
import * as C from '../../core/collection';
import { CONDITION_NAME, CONDITIONS, emptyData, ENERGY_TYPES, LANG_NAME, LANGS, TYPE_NAME } from '../../core/models';
import { useStore } from '../../lib/store';
import { supabaseConfigured } from '../../lib/supabase';
import { FIXED, setThemeMode, THEME_MODE_NAME, ThemeMode, TYPE_COLOR, TYPE_ICON, useThemeMode } from '../../lib/theme';

function Group({ title, children, footer }: { title: string; children: React.ReactNode; footer?: string }) {
  const { surface, line, muted } = useTheme();
  return (
    <View style={{ marginTop: 20 }}>
      <Text style={{ color: muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginLeft: 4, marginBottom: 8 }}>{title.toUpperCase()}</Text>
      <View style={{ backgroundColor: surface, borderRadius: 18, borderWidth: 1, borderColor: line, overflow: 'hidden' }}>{children}</View>
      {footer && <Text style={{ color: muted, fontSize: 12, marginTop: 6, marginHorizontal: 4 }}>{footer}</Text>}
    </View>
  );
}

function Item({ title, sub, value, onPress, danger, right }: { title: string; sub?: string; value?: string; onPress?: () => void; danger?: boolean; right?: React.ReactNode }) {
  const { line, muted, text } = useTheme();
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} onPress={onPress} disabled={!onPress && !right}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderTopWidth: 1, borderTopColor: line, marginTop: -1 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: danger ? FIXED.bad : text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
        {sub && <Text style={{ color: muted, fontSize: 12.5, marginTop: 1 }}>{sub}</Text>}
      </View>
      {value != null && <Text style={{ color: muted, fontWeight: '700' }}>{value}</Text>}
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={16} color={muted} /> : null)}
    </Pressable>
  );
}

export default function Profile() {
  const s = useStore();
  const { data, change, account, sync, syncNow, signOut, deleteCloudData, claudeKey, saveClaudeKey, priceKey, savePriceKey, show, setGuest, consulta } = s;
  const { bg, text, muted, sunk, line } = useTheme();
  const themeMode = useThemeMode();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(data.profile.trainerName);
  const [key, setKey] = useState('');
  const [pkey, setPkey] = useState('');
  const t = C.totals(data);
  const set = <K extends keyof typeof data.settings>(k: K, v: (typeof data.settings)[K]) =>
    change(null, (d) => ({ ...C.clone(d), settings: { ...d.settings, [k]: v } }), false, { semConta: true }); // ajuste de consulta: vale sem conta

  async function exportCSV() {
    const csv = C.toCSV(data);
    try { await Share.share({ message: csv, title: 'Fichário TCG.csv' }); }
    catch { await Clipboard.setStringAsync(csv); show('Planilha copiada (CSV)'); }
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <DexHeader right={consulta ? undefined :
        <Pressable accessibilityRole="button" onPress={() => { setName(data.profile.trainerName); setEditing(!editing); }}
          style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.18)' }}>
          <Text style={{ color: '#fff', fontWeight: '800' }}>{editing ? 'Fechar' : 'Editar'}</Text>
        </Pressable>}>
        <Row style={{ gap: 14, marginTop: 4 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: '#fff', padding: 4 }}>
            <View style={{ flex: 1, borderRadius: 30, backgroundColor: TYPE_COLOR[data.profile.favoriteType], alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={TYPE_ICON[data.profile.favoriteType] as any} size={28} color="#fff" />
            </View>
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <HeaderTitle>{data.profile.trainerName || 'Treinador(a)'}</HeaderTitle>
            <HeaderSub>{account ? `${account.email ?? 'Conta conectada'}${account.username ? ' · @' + account.username : ''}` : 'Sem conta, só neste aparelho'}</HeaderSub>
            <View style={{ alignSelf: 'flex-start' }}><SyncPill /></View>
          </View>
        </Row>
        <Text style={{ color: '#fff', fontWeight: '700' }}>{t.copies} cartas · {data.followedSets.length} coleções</Text>
      </DexHeader>
      <View style={{ paddingHorizontal: 18 }}>
        {editing && (
          <Group title="Editar perfil">
            <View style={{ padding: 14, gap: 10 }}>
              <T size={12.5} muted weight="800">Nome de treinador(a)</T>
              <TextInput value={name} onChangeText={setName} maxLength={30} placeholder="Ash, Misty…" placeholderTextColor={muted} accessibilityLabel="Nome de treinador(a)"
                style={{ backgroundColor: sunk, borderRadius: 12, padding: 12, color: text, fontSize: 15 }} />
              <T size={12.5} muted weight="800">Tipo favorito (cor do avatar)</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {ENERGY_TYPES.map((ty) => <Chip key={ty} label={TYPE_NAME[ty]} on={data.profile.favoriteType === ty}
                  onPress={() => change(null, (d) => ({ ...C.clone(d), profile: { ...d.profile, favoriteType: ty } }), false)} />)}
              </View>
              <Pressable accessibilityRole="button" onPress={() => { change('Perfil atualizado', (d) => ({ ...C.clone(d), profile: { ...d.profile, trainerName: name.trim().slice(0, 30) } }), false); setEditing(false); }}
                style={{ backgroundColor: FIXED.pokeball, borderRadius: 14, padding: 13, alignItems: 'center' }}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>Salvar</Text>
              </Pressable>
            </View>
          </Group>
        )}

        <Group title="Conta" footer={account ? 'Sua coleção fica salva na conta e volta em qualquer aparelho: navegador, iPhone ou Android.' : undefined}>
          {account ? (
            <>
              <Item title="Sincronizar agora" value={sync === 'saving' ? 'Salvando…' : sync === 'error' ? 'Falhou, toque para tentar' : 'Em dia'} onPress={syncNow} />
              <Item title="Sair da conta" sub="Seus dados continuam salvos na nuvem" onPress={() => confirm('Sair da conta?', 'Sua coleção continua salva na nuvem. Para ver de novo, é só entrar com a mesma conta.', 'Sair', signOut)} />
              <Item title="Apagar meus dados na nuvem" danger onPress={() => confirm('Apagar seus dados na nuvem?',
                'A coleção salva na conta é apagada e você sai. Cartas que você pôs para troca continuam lá. Isso não pode ser desfeito.', 'Apagar',
                async () => show((await deleteCloudData()) ? 'Dados apagados da nuvem' : 'Não consegui apagar agora. Tente de novo.'))} />
            </>
          ) : supabaseConfigured ? (
            <Item title="Entrar ou criar conta" sub="Sem conta você só consulta cartas e preços. Com conta: álbum, desejos, personalização e trocas" onPress={() => { setGuest(false); router.push('/entrar'); }} />
          ) : (
            <Item title="Login ainda não configurado" sub="Siga o passo “App” do README para ligar o Supabase." />
          )}
        </Group>

        <Group title="Extras">
          <Item title="Bot do WhatsApp · plus" sub="Preço, “quem tem” e aviso de trocas no grupo dos amigos" onPress={() => router.push('/bot')} />
          {!consulta && <Item title="Lista de desejos e repetidas" onPress={() => router.push('/desejos')} />}
        </Group>

        {!consulta && (
        <Group title="Personalização">
          <Item title="Personalizar com IA" sub="Mude a tela de início, a cor e crie álbuns conversando" onPress={() => router.push('/personalizar')} />
          <Item title="Versões anteriores" value={String(data.history.length)} onPress={() => router.push('/versoes')} />
          <Item title="Voltar ao padrão" sub="Tela de início, cor e fichário originais" onPress={() => s.applyPlan([{ op: 'reset' }])} />
        </Group>
        )}

        <Group title="Aparência" footer="Automático segue o modo claro ou escuro do celular.">
          <View style={{ flexDirection: 'row', gap: 8, padding: 12 }} accessibilityRole="radiogroup">
            {(['auto', 'claro', 'escuro'] as ThemeMode[]).map((m) => {
              const on = themeMode === m;
              return (
                <Pressable key={m} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setThemeMode(m)}
                  style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: 12, borderWidth: 2,
                    borderColor: on ? FIXED.pokeball : line, backgroundColor: on ? sunk : 'transparent' }}>
                  <Ionicons name={m === 'auto' ? 'phone-portrait-outline' : m === 'claro' ? 'sunny' : 'moon'} size={20} color={on ? FIXED.pokeball : muted} />
                  <Text style={{ color: text, fontWeight: on ? '800' : '600', fontSize: 13 }}>{THEME_MODE_NAME[m]}</Text>
                </Pressable>
              );
            })}
          </View>
        </Group>

        <Group title="Preços" footer="Com os preços do Brasil, o app mostra os valores em R$ e as lojas Liga Pokémon e Mercado Livre.">
          <Item title="Moeda principal" value="US$ (mercado dos EUA)" />
          <Item title="Mostrar preços do Brasil" right={<Switch value={data.settings.showBRL} onValueChange={(v) => set('showBRL', v)} accessibilityLabel="Mostrar preços do Brasil" />} />
          {data.settings.showBRL && (
            <Item title="Cotação do dólar" right={
              <TextInput defaultValue={data.settings.usdToBRL.toFixed(2).replace('.', ',')} keyboardType="decimal-pad" accessibilityLabel="Cotação do dólar"
                onEndEditing={(e) => { const v = Number(e.nativeEvent.text.replace(',', '.')); if (v > 0 && v < 100) set('usdToBRL', v); }}
                style={{ color: text, fontWeight: '800', minWidth: 60, textAlign: 'right' }} />} />
          )}
          <Item title="Alertas de preço" right={<Switch value={data.settings.priceAlerts} onValueChange={(v) => set('priceAlerts', v)} accessibilityLabel="Alertas de preço" />} />
        </Group>

        <Group title="Cartas">
          <View style={{ padding: 14, gap: 8 }}>
            <T size={14} weight="700">Estado padrão ao escanear</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {CONDITIONS.map((c) => <Chip key={c} label={c} on={data.settings.defaultCondition === c} onPress={() => set('defaultCondition', c)} />)}
            </View>
            <T size={12} muted>{CONDITION_NAME[data.settings.defaultCondition]}</T>
            <T size={14} weight="700" style={{ marginTop: 6 }}>Idioma padrão</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {LANGS.map((l) => <Chip key={l} label={LANG_NAME[l]} on={data.settings.defaultLang === l} onPress={() => set('defaultLang', l)} />)}
            </View>
          </View>
        </Group>

        <Group title="Preços das cartas graduadas" footer="A chave é grátis (100 créditos por dia, 2 por carta) e fica só neste aparelho. Sem ela, PSA 9, PSA 10 e CGC 9.5 aparecem como estimativa e as outras notas só com o link das vendas.">
          <View style={{ padding: 14, gap: 10 }}>
            <T size={14} weight="700">Chave do PokemonPriceTracker</T>
            <T size={12.5} muted>Crie a conta grátis em pokemonpricetracker.com e copie a chave da API. Com ela o app mostra o preço real de venda: PSA 10, CGC Pristine 10, CGC 10, BGS, SGC e TAG.</T>
            <TextInput value={pkey} onChangeText={setPkey} secureTextEntry autoCapitalize="none" autoCorrect={false} accessibilityLabel="Chave dos preços das graduadas"
              placeholder={priceKey ? 'Chave salva neste aparelho' : 'Cole a chave aqui'} placeholderTextColor={muted}
              style={{ backgroundColor: sunk, borderRadius: 12, padding: 12, color: text, fontFamily: 'Courier' }} />
            <Row>
              <Pressable accessibilityRole="button" disabled={!pkey.trim()} onPress={async () => { await savePriceKey(pkey); setPkey(''); show('Chave de preços salva neste aparelho'); }}
                style={{ flex: 1, backgroundColor: FIXED.ink, borderRadius: 12, padding: 12, alignItems: 'center', opacity: pkey.trim() ? 1 : 0.4 }}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>Ativar preços reais</Text>
              </Pressable>
              {!!priceKey && (
                <Pressable accessibilityRole="button" onPress={async () => { await savePriceKey(''); show('Chave de preços apagada'); }}
                  style={{ flex: 1, backgroundColor: FIXED.bad + '24', borderRadius: 12, padding: 12, alignItems: 'center' }}>
                  <Text style={{ color: FIXED.bad, fontWeight: '800' }}>Apagar chave de preços</Text>
                </Pressable>
              )}
            </Row>
          </View>
        </Group>

        {!consulta && (
        <Group title="Inteligência artificial" footer="A chave é sua e fica só neste aparelho; ela nunca vai para a nuvem. Sem chave, a personalização funciona de forma mais simples e o scan pela foto fica desligado.">
          <View style={{ padding: 14, gap: 10 }}>
            <T size={14} weight="700">Chave da API do Claude</T>
            <T size={12.5} muted>Crie em platform.claude.com. Ela é usada para identificar as cartas pela foto e entender pedidos livres de personalização.</T>
            <TextInput value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false} accessibilityLabel="Chave da API do Claude"
              placeholder={claudeKey ? 'Chave salva neste aparelho' : 'sk-ant-…'} placeholderTextColor={muted}
              style={{ backgroundColor: sunk, borderRadius: 12, padding: 12, color: text, fontFamily: 'Courier' }} />
            <Row>
              <Pressable accessibilityRole="button" disabled={!key.trim()} onPress={async () => { await saveClaudeKey(key); setKey(''); show('Chave salva neste aparelho'); }}
                style={{ flex: 1, backgroundColor: FIXED.ink, borderRadius: 12, padding: 12, alignItems: 'center', opacity: key.trim() ? 1 : 0.4 }}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>Salvar chave</Text>
              </Pressable>
              {!!claudeKey && (
                <Pressable accessibilityRole="button" onPress={async () => { await saveClaudeKey(''); show('Chave apagada'); }}
                  style={{ flex: 1, backgroundColor: FIXED.bad + '24', borderRadius: 12, padding: 12, alignItems: 'center' }}>
                  <Text style={{ color: FIXED.bad, fontWeight: '800' }}>Apagar chave</Text>
                </Pressable>
              )}
            </Row>
          </View>
        </Group>
        )}

        {!consulta && (
        <Group title="Dados">
          <Item title="Exportar planilha (CSV)" sub="Todas as cartas com estado, variante e valor" onPress={exportCSV} />
          <Item title="Apagar coleção" sub="Tira todas as cartas, coleções e desejos" danger onPress={() => confirm('Apagar a coleção?', 'Saem todas as cartas, coleções e desejos. Dá para desfazer logo depois.', 'Apagar tudo',
            () => change('Coleção apagada', (d) => ({ ...emptyData(), settings: d.settings, profile: d.profile, layout: d.layout })))} />
        </Group>
        )}
        <Text style={{ color: muted, fontSize: 12, textAlign: 'center', marginTop: 20 }}>
          Fichário TCG 0.1 · Cartas, imagens e preços: TCGdex. Pokémon é marca da Nintendo, Creatures e Game Freak. App não oficial.
        </Text>
      </View>
    </ScrollView>
  );
}
