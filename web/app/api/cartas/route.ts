import { NextResponse, type NextRequest } from 'next/server';
import { searchCards } from '@/lib/tcgdex';

// GET /api/cartas?q=charizard 4  → lista de cartas com preço
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get('q') ?? '';
  if (q.trim().length < 2) return NextResponse.json([]);
  try {
    const cards = await searchCards(q);
    return NextResponse.json(cards);
  } catch {
    return NextResponse.json({ error: 'Falha ao consultar a TCGdex' }, { status: 502 });
  }
}
