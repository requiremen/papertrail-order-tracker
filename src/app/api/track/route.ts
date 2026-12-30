import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getToday, SUPPORT_EMAIL } from '@/config';
import { lookupCustomerOrder } from '@/domain/customerStatus';
import { normaliseReference } from '@/domain/order';
import { badRequest, errorResponse, readJson } from '@/server/http';
import { findOrder } from '@/server/orders';
import { clientKeyFromRequest, trackRateLimiter } from '@/server/rateLimit';

// Shape-only validation: do not reject non-matching reference/email formats
// with 400 so callers cannot probe format rules to distinguish misses.
const bodySchema = z.object({
  reference: z.string().trim().min(1, 'Enter your order reference').max(40),
  email: z.string().trim().min(1, 'Enter your email address').max(200),
});

/**
 * POST /api/track
 * Uses POST so customer email addresses stay out of URLs and access logs.
 */
export async function POST(request: Request) {
  const limit = trackRateLimiter.check(clientKeyFromRequest(request), Date.now());
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many lookup attempts. Please wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  const body = bodySchema.safeParse(await readJson(request));
  if (!body.success) return badRequest(body.error);

  try {
    const order = await findOrder(normaliseReference(body.data.reference));
    const result = lookupCustomerOrder(order, body.data.email, getToday(), SUPPORT_EMAIL);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 404 });
    }
    return NextResponse.json({ order: result.view });
  } catch (error) {
    return errorResponse(error);
  }
}
