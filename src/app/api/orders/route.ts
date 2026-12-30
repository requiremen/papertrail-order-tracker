import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getToday } from '@/config';
import { STATUS_FILTERS } from '@/domain/order';
import { orderStageSchema } from '@/domain/schemas';
import { badRequest, errorResponse } from '@/server/http';
import { listOrders } from '@/server/orders';

// Without this, Next.js may cache a GET route handler at build time.
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  stage: orderStageSchema.optional(),
  status: z.enum(STATUS_FILTERS).optional(),
});

/** GET /api/orders?stage=SUBMITTED&status=LATE_OR_AT_RISK */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = querySchema.safeParse({
    stage: params.get('stage') || undefined,
    status: params.get('status') || undefined,
  });
  if (!query.success) return badRequest(query.error);

  try {
    const today = getToday();
    const orders = await listOrders(today, query.data);
    return NextResponse.json({ today, orders });
  } catch (error) {
    return errorResponse(error);
  }
}
