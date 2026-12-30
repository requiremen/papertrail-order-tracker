import { NextResponse } from 'next/server';
import { getToday } from '@/config';
import { pickTodaysTen } from '@/domain/priority';
import { PRIORITY_WEIGHTS } from '@/domain/priorityWeights';
import { errorResponse } from '@/server/http';
import { getAllOrders } from '@/server/orders';

export const dynamic = 'force-dynamic';

/** GET /api/today — transparent top-10 worklist for the operations lead. */
export async function GET() {
  try {
    const today = getToday();
    const orders = await getAllOrders();
    return NextResponse.json({
      today,
      weights: PRIORITY_WEIGHTS,
      ...pickTodaysTen(orders, today),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
