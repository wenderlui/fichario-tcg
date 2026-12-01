// "Personalizar com IA": o usuário pede, a IA mostra o que vai mudar, o usuário aplica.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Chip, Row, T, useTheme } from '../components/ui';
import { cardById, setById } from '../core/collection';
import { describe, isRequest } from '../core/personalization';
import { Plan, useStore } from '../lib/store';
import { FIXED } from '../lib/theme';
import { PrecisaConta } from '../components/PrecisaConta';

const SUGGESTIONS = ['Comece pela minha lista de desejos', 'Deixe o app com a cor do tipo Água', 'Crie um álbum só com Charizards',
  'Álbum com cartas acima de US$ 50', 'Fichário 4×4', 'Quero completar a 151 até dezembro', 'Coloque minha carta mais valiosa em destaque',
  'Esconda os alertas de preço', 'Mostrar preços em reais'];

type Msg = { me: boolean; text: string };

function PersonalizeConteudo() {
  const { plan, applyPlan, data, lookupCard, claudeKey } = useStore();
  const { bg, surface, sunk, text, muted, top } = useTheme();
  const insets = useSafeAreaInsets();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [msgs, setMsgs] = useState<Msg[]>([{ me: false, text: 'Oi! Diga o que você quer mudar no app. Por exemplo: “comece pela lista de desejos e deixe tudo azul”.' }]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [pending, setPending] = useState<Plan | null>(null);

  async function send(t: string) {
    const q = t.trim();
    if (!q || thinking) return;
    setInput(''); setPending(null); setThinking(true);
    setMsgs((m) => [...m, { me: true, text: q }]);
    let p: Plan;
    try {
      p = await plan(q);
    } catch {
      p = { reply: 'Algo deu errado aqui. Tente de novo em instantes.', actions: [], viaClaude: false };
    } finally {
      setThinking(false); // nunca fica preso em "Pensando…"
    }
    setMsgs((m) => [...m, { me: false, text: p.reply || (p.actions.length ? 'Preparei estas mudanças:' : 'Não entendi bem. Pode dizer de outro jeito?') }]);
    if (p.actions.length) setPending(p);
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }

  const cardName = (id: string) => { const c = lookupCard(id)?.card ?? cardById(data, id); return c ? `${c.name} (${c.number})` : null; };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: bg }}>
      <Row style={{ justifyContent: 'space-between', paddingTop: insets.top + 12, paddingHorizontal: 18, paddingBottom: 8 }}>
        <Row style={{ gap: 10 }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: top + '22', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="sparkles" size={18} color={top} /></View>
          <T size={20} weight="800">Personalizar com IA</T>
        </Row>
        <Pressable accessibilityLabel="Fechar" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}><Ionicons name="close-circle" size={30} color={muted} /></Pressable>
      </Row>
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 8 }}>
        <T size={13} muted>Peça em português. A IA mostra o que vai mudar e você decide se aplica. Tudo pode ser desfeito.</T>
        {msgs.map((m, i) => (
          <View key={i} style={{ alignSelf: m.me ? 'flex-end' : 'flex-start', maxWidth: '88%', backgroundColor: m.me ? FIXED.ink : surface, borderRadius: 16, padding: 12 }}>
            <Text style={{ color: m.me ? '#fff' : text, fontWeight: '600', fontSize: 14.5 }}>{m.text}</Text>
          </View>
        ))}
        {thinking && <Row><ActivityIndicator /><T muted weight="700">Pensando…</T></Row>}
        {pending && (
          <View style={{ backgroundColor: surface, borderRadius: 18, padding: 14, gap: 10 }}>
            <T size={11} muted weight="800">O QUE VAI MUDAR</T>
            {pending.actions.map((a, i) => (
              <Row key={i} style={{ alignItems: 'flex-start', gap: 8 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: isRequest(a) ? FIXED.gold : FIXED.good }} />
                <T size={14} weight="700" style={{ flex: 1 }}>{describe(a, cardName, (id) => setById(data, id)?.name)}</T>
              </Row>
            ))}
            <Row>
              <Button kind="ghost" title="Descartar" style={{ flex: 1 }} onPress={() => { setPending(null); setMsgs((m) => [...m, { me: false, text: 'Tudo bem, nada foi alterado.' }]); }} />
              <Button title={pending.actions.every(isRequest) ? 'Anotar' : 'Aplicar'} style={{ flex: 1 }} onPress={() => {
                applyPlan(pending.actions); setPending(null);
                setMsgs((m) => [...m, { me: false, text: 'Pronto! Se não gostar, toque em Desfazer ou volte uma versão no Perfil.' }]);
              }} />
            </Row>
            <T size={12} muted>{pending.viaClaude ? 'Interpretado pelo Claude.' : claudeKey ? 'O Claude não respondeu agora; o app interpretou sozinho.' : 'Interpretado no próprio aparelho. Salve sua chave do Claude no Perfil para pedidos mais livres.'}</T>
          </View>
        )}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 6, paddingVertical: 8 }}>
        {SUGGESTIONS.map((s) => <Chip key={s} label={s} onPress={() => send(s)} />)}
      </ScrollView>
      <Row style={{ margin: 12, marginBottom: insets.bottom + 12, backgroundColor: sunk, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 6 }}>
        <TextInput value={input} onChangeText={setInput} onSubmitEditing={() => send(input)} returnKeyType="send" placeholder="O que você quer mudar?" maxLength={500}
          placeholderTextColor={muted} accessibilityLabel="Pedido de personalização" editable={!thinking} style={{ flex: 1, minWidth: 0, fontSize: 15, color: text, paddingVertical: 8 }} />
        <Pressable accessibilityLabel="Enviar" disabled={!input.trim() || thinking} onPress={() => send(input)}>
          <Ionicons name="arrow-up-circle" size={32} color={input.trim() ? top : muted} />
        </Pressable>
      </Row>
    </KeyboardAvoidingView>
  );
}

/** Sem conta só dá para consultar cartas: esta tela salva no álbum, então pede para entrar. */
export default function Personalize() {
  const { consulta } = useStore();
  return consulta ? <PrecisaConta titulo="Personalizar o app" texto="A personalização fica salva na sua conta (cor, fichário, tela de início, álbuns e meta)." voltar /> : <PersonalizeConteudo />;
}
