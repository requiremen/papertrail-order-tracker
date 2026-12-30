import { NextResponse } from 'next/server';
import { normaliseReference } from '@/domain/order';
import { errorResponse } from '@/server/http';
import { getOrderHistory } from '@/server/orders';

export const dynamic = 'force-dynamic';

/** GET /api/orders/PT-1001/history — staff only; never exposed to customers. */
export async function GET(_request: Request, { params }: { params: { reference: string } }) {
  try {
    const history = await getOrderHistory(normaliseReference(params.reference));
    return NextResponse.json({ history });
  } catch (error) {
    return errorResponse(error);
  }
}
