import { useColorScheme } from 'react-native';
import { EnergyType } from '../core/models';

export const TYPE_COLOR: Record<EnergyType, string> = {
  fire: '#E25B32', water: '#3383D6', grass: '#4C9A47', lightning: '#E0A90E', psychic: '#9455C2', fighting: '#B86A37',
  dark: '#3F4459', metal: '#7A8794', dragon: '#6B5BC9', fairy: '#D86BA8', colorless: '#9097A3',
};

/** Cores do topo de Pokédex conforme o tema escolhido. */
export const THEME_COLORS: Record<EnergyType, [string, string]> = {
  fire: ['#DC2F3A', '#B21E2A'], water: ['#2C72D6', '#1B4FA0'], grass: ['#2C9450', '#1D6B37'], lightning: ['#C98A0A', '#8F6200'],
  psychic: ['#8A47BF', '#62308E'], dark: ['#3A3F55', '#23263A'], fighting: ['#B4602F', '#86421C'], metal: ['#5F6B78', '#414A55'],
  dragon: ['#5B4BB8', '#3D3185'], fairy: ['#C2508F', '#913766'], colorless: ['#6D7584', '#4C5361'],
};

export const TYPE_ICON: Record<EnergyType, string> = {
  fire: 'flame', water: 'water', grass: 'leaf', lightning: 'flash', psychic: 'eye', fighting: 'hand-left',
  dark: 'moon', metal: 'shield', dragon: 'bonfire', fairy: 'sparkles', colorless: 'star',
};

export const FIXED = {
  pokeball: '#DC2F3A', ink: '#16171C', lens: '#2A8FE6', lcd: '#0F2B25', lcdText: '#7DF0B6', lcdDim: '#3E8C6C',
  gold: '#C9921B', good: '#1C8A57', bad: '#C8332D', frameA: '#F8DC57', frameB: '#E4B11F',
};

export type Palette = { bg: string; surface: string; sunk: string; pocket: string; text: string; muted: string; line: string };

const LIGHT: Palette = { bg: '#F1F3F8', surface: '#FFFFFF', sunk: '#E6E9F1', pocket: '#D8DCE6', text: '#1A1C24', muted: '#5F6677', line: '#D7DBE5' };
const DARK: Palette = { bg: '#0F1218', surface: '#181C25', sunk: '#1F2430', pocket: '#262C3A', text: '#EEF0F5', muted: '#99A1B3', line: '#2A3040' };

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? DARK : LIGHT;
}
