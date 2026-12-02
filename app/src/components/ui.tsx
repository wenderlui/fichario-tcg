// Peças visuais com cara de Pokédex: topo vermelho com lente e LEDs, visor de LCD,
// Pokébola, botões, selos e o aviso com Desfazer.
import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EnergyType } from '../core/models';
import { useStore } from '../lib/store';
import { FIXED, THEME_COLORS, TYPE_COLOR, TYPE_ICON, usePalette } from '../lib/theme';

export const font = {
  display: { fontWeight: '800' as const, letterSpacing: -0.5 },
  mono: { fontFamily: 'Courier', fontVariant: ['tabular-nums' as const] },
};

export function useTheme() {
  const { data } = useStore();
  const [top, deep] = THEME_COLORS[data.layout.theme];
  return { top, deep, ...usePalette() };
}

export function T({ style, muted, size = 15, weight = '600', children, numberOfLines }: {
  style?: StyleProp<TextStyle>; muted?: boolean; size?: number; weight?: TextStyle['fontWeight']; children: React.ReactNode; numberOfLines?: number;
}) {
  const p = usePalette();
  return <Text numberOfLines={numberOfLines} style={[{ color: muted ? p.muted : p.text, fontSize: size, fontWeight: weight }, style]}>{children}</Text>;
}

export function Lens({ size = 46 }: { size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: FIXED.lens, borderWidth: size * 0.08, borderColor: '#fff',
        shadowColor: '#6EC8FF', shadowOpacity: 0.7, shadowRadius: 8, elevation: 4, alignItems: 'flex-start', justifyContent: 'flex-start' }}>
        <View style={{ width: size * 0.28, height: size * 0.28, borderRadius: size, backgroundColor: 'rgba(255,255,255,0.75)', margin: size * 0.12 }} />
      </View>
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
        {['#FF6B6B', '#FFD43B', '#51CF66'].map((c) => (
          <View key={c} style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: c, borderWidth: 2, borderColor: 'rgba(0,0,0,0.25)' }} />
        ))}
      </View>
    </View>
  );
}

/** Topo da tela na cor do tema, com a lente da Pokédex. */
export function DexHeader({ children, right, left, lens = true }: { children?: React.ReactNode; right?: React.ReactNode; left?: React.ReactNode; lens?: boolean }) {
  const { top, deep } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: top, paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: 20, borderBottomLeftRadius: 30,
      borderBottomRightRadius: 30, borderBottomWidth: 4, borderBottomColor: deep, gap: 8, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: -60, top: -30, width: 210, height: 210, borderRadius: 105, borderWidth: 16, borderColor: 'rgba(255,255,255,0.09)' }} />
      {(lens || right || left) && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>{left ?? (lens ? <Lens /> : <View />)}{right}</View>}
      {children}
    </View>
  );
}

export const HeaderTitle = ({ children }: { children: React.ReactNode }) => <Text style={[{ color: '#fff', fontSize: 30, marginTop: 4 }, font.display]}>{children}</Text>;
export const HeaderSub = ({ children }: { children: React.ReactNode }) => <Text style={{ color: 'rgba(255,255,255,0.88)', fontSize: 13.5, fontWeight: '700' }}>{children}</Text>;

export function LCD({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ backgroundColor: '#E9EBEF', borderRadius: 16, padding: 6 }, style]}>
      <View style={{ backgroundColor: FIXED.lcd, borderRadius: 11, padding: 12, gap: 4 }}>{children}</View>
    </View>
  );
}
export const LcdText = ({ children, size = 14, dim }: { children: React.ReactNode; size?: number; dim?: boolean }) => (
  <Text style={[font.mono, { color: dim ? FIXED.lcdDim : FIXED.lcdText, fontSize: size }]}>{children}</Text>
);

export function Pokeball({ size = 62 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', borderWidth: size * 0.055, borderColor: FIXED.ink, backgroundColor: '#fff' }}>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '45%', backgroundColor: FIXED.pokeball }} />
      <View style={{ position: 'absolute', top: '45%', left: 0, right: 0, height: '10%', backgroundColor: FIXED.ink }} />
      <View style={{ position: 'absolute', top: '50%', left: '50%', width: size * 0.34, height: size * 0.34, marginLeft: -size * 0.17, marginTop: -size * 0.17,
        borderRadius: size, backgroundColor: '#fff', borderWidth: size * 0.07, borderColor: FIXED.ink }} />
    </View>
  );
}

export function Pill({ text, dot = '#51CF66' }: { text: string; dot?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 99, backgroundColor: 'rgba(0,0,0,0.2)' }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} />
      <Text style={{ color: '#fff', fontSize: 11.5, fontWeight: '800' }}>{text}</Text>
    </View>
  );
}

export function SyncPill() {
  const { account, sync } = useStore();
  if (!account) return <Pill text="Só neste aparelho" dot="#C9CED8" />;
  if (sync === 'saving') return <Pill text="Salvando…" dot="#FFD43B" />;
  if (sync === 'error') return <Pill text="Falha ao salvar" dot="#FF8A8A" />;
  return <Pill text="Salvo na nuvem" />;
}

export function Tag({ text, color }: { text: string; color: string }) {
  return <Text style={{ fontSize: 10.5, fontWeight: '900', color, backgroundColor: color + '2E', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, overflow: 'hidden' }}>{text}</Text>;
}

export function Energy({ type, size = 20 }: { type: EnergyType; size?: number }) {
  return (
    <View accessibilityLabel={type} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: TYPE_COLOR[type], alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={TYPE_ICON[type] as any} size={size * 0.58} color="#fff" />
    </View>
  );
}

type BtnKind = 'primary' | 'ghost' | 'danger' | 'dangerSolid' | 'light';
export function Button({ title, onPress, kind = 'primary', icon, disabled, busy, style }: {
  title: string; onPress: () => void; kind?: BtnKind; icon?: string; disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const { top, sunk, text } = useTheme();
  const bg = { primary: top, ghost: sunk, danger: FIXED.bad + '24', dangerSolid: FIXED.bad, light: '#fff' }[kind];
  const fg = { primary: '#fff', ghost: text, danger: FIXED.bad, dangerSolid: '#fff', light: '#1F1F1F' }[kind];
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [{ minHeight: 50, borderRadius: 16, paddingHorizontal: 16, backgroundColor: bg, flexDirection: 'row', gap: 8,
        alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }, kind === 'light' && { borderWidth: 1.5, borderColor: '#D5D8DE' }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon as any} size={18} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: 15.5, fontWeight: '800' }}>{title}</Text>
    </Pressable>
  );
}

export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress}
      style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: on ? p.text : p.surface, borderWidth: 1, borderColor: on ? p.text : p.line }}>
      <Text style={{ color: on ? p.bg : p.text, fontSize: 13, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<K extends string>({ options, value, onChange }: { options: [K, string][]; value: K; onChange: (k: K) => void }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: p.sunk, borderRadius: 14, padding: 4, gap: 3 }}>
      {options.map(([k, label]) => (
        <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: value === k }} onPress={() => onChange(k)}
          style={{ flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center', backgroundColor: value === k ? p.surface : 'transparent' }}>
          <Text style={{ fontSize: 13.5, fontWeight: '800', color: value === k ? p.text : p.muted }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 }}>
      <T size={20} weight="700">{title}</T>
      {typeof right === 'string' ? <T size={13} muted weight="700">{right}</T> : right}
    </View>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const p = usePalette();
  return <View style={[{ backgroundColor: p.surface, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: p.line, padding: 14 }, style]}>{children}</View>;
}

export function Hint({ text, onPress }: { text: string; onPress?: () => void }) {
  const p = usePalette();
  const { top } = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', padding: 14, borderRadius: 18, borderWidth: 2, borderStyle: 'dashed', borderColor: p.line }}>
      {onPress && <Ionicons name="sparkles" size={18} color={top} />}
      <Text style={{ flex: 1, color: p.muted, fontWeight: '700', fontSize: 13.5 }}>{text}</Text>
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress}>{body}</Pressable> : body;
}

export function HPBar({ progress, height = 8 }: { progress: number; height?: number }) {
  return (
    <View accessibilityLabel={`${Math.round(progress * 100)} por cento`} style={{ height, borderRadius: height, backgroundColor: 'rgba(127,127,127,0.2)', overflow: 'hidden' }}>
      <View style={{ height, width: `${Math.max(3, Math.min(100, progress * 100))}%`, borderRadius: height, backgroundColor: '#3CC56B' }} />
    </View>
  );
}

export function ToastBar() {
  const { toast, undo } = useStore();
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 96, alignItems: 'center' }}>
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: FIXED.ink, borderRadius: 14, paddingVertical: 11, paddingHorizontal: 16, maxWidth: '92%' }}>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14, flexShrink: 1 }}>{toast.text}</Text>
        {toast.undo && <Pressable accessibilityRole="button" onPress={undo}><Text style={{ color: '#FFD43B', fontWeight: '900' }}>Desfazer</Text></Pressable>}
      </View>
    </View>
  );
}

export const Row = ({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10 }, style]}>{children}</View>
);

/** "‹ Início" no topo das telas internas. */
/** Botão "Voltar" com texto (não só ícone): sempre dá para sair da tela. Sem tela anterior, vai para o início. */
export function Voltar({ onPress, label = 'Voltar' }: { onPress?: () => void; label?: string }) {
  const { text, sunk } = useTheme();
  const sair = onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Fechar" onPress={sair}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 8, paddingRight: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: sunk }}>
      <Ionicons name="chevron-back" size={18} color={text} />
      <Text style={{ color: text, fontWeight: '800', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function BackButton({ label = 'Início' }: { label?: string }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
      <Ionicons name="chevron-back" size={20} color="#fff" />
      <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}
