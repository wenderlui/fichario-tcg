export type Profile = {
  id: string;
  username: string;
  display_name: string;
  whatsapp: string | null;
};

export type TradeCard = {
  id: number;
  owner_id: string;
  card_id: string;
  name: string;
  number: string | null;
  set_name: string | null;
  rarity: string | null;
  image: string | null;
  price_usd: number | null;
  condition: string;
  quantity: number;
  notes: string | null;
};

export type TradeRequest = {
  id: number;
  from_user: string;
  to_user: string;
  wanted_card_id: number;
  offered_card_id: number | null;
  message: string | null;
  status: 'pendente' | 'aceita' | 'recusada' | 'cancelada';
  created_at: string;
};

export const CONDITIONS: Record<string, string> = {
  NM: 'Quase nova (NM)',
  LP: 'Pouco usada (LP)',
  MP: 'Usada (MP)',
  HP: 'Muito usada (HP)',
  DMG: 'Danificada',
};
