import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getToday } from '@/config';
import { normaliseReference } from '@/domain/order';
import { stageSchema } from '@/domain/schemas';
import { badRequest, errorResponse, readJson } from '@/server/http';
import { applyOrderAction } from '@/server/orders';

const actor = z.string().trim().min(1, 'Enter your name before making changes').max(60);
// Zod only checks the shape here. Whether a reason may be empty is a business
// rule, so the domain layer decides it (and returns the error message).
const reason = z.string().max(500);

const bodySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('MOVE'), toStage: stageSchema, actor }),
  z.object({ type: z.literal('HOLD'), reason, actor }),
  z.object({ type: z.literal('RESUME'), actor }),
  z.object({ type: z.literal('SET_HOLD_REASON'), reason, actor }),
]);

/**
 * POST /api/orders/PT-1001/actions
 * Body: { type: "MOVE", toStage: "ISSUED", actor: "Riya" }
 *     | { type: "HOLD", reason: "...", actor } | { type: "RESUME", actor }
 *     | { type: "SET_HOLD_REASON", reason: "...", actor }
 */
export async function POST(request: Request, { params }: { params: { reference: string } }) {
  const body = bodySchema.safeParse(await readJson(request));
  if (!body.success) return badRequest(body.error);

  const { actor: actorName, ...action } = body.data;
  try {
    const outcome = await applyOrderAction(normaliseReference(params.reference), action, actorName, getToday());
    return NextResponse.json(outcome);
  } catch (error) {
    return errorResponse(error);
  }
}
