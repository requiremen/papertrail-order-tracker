import { NextResponse } from 'next/server';
import type { ZodError } from 'zod';
import { ConcurrentUpdateError, OrderNotFoundError, RuleViolationError } from './orders';

/** Turn a Zod error into a short, readable 400 response. */
export function badRequest(error: ZodError) {
  const message = error.issues
    .map((issue) => (issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message))
    .join('; ');
  return NextResponse.json({ error: message }, { status: 400 });
}

/** Map known errors to HTTP status codes; anything else is a 500 and gets logged. */
export function errorResponse(error: unknown) {
  if (error instanceof OrderNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  // 422: the request is well-formed but breaks a business rule.
  if (error instanceof RuleViolationError) {
    return NextResponse.json({ error: error.message }, { status: 422 });
  }
  // 409 Conflict: someone else changed the order between our read and write.
  if (error instanceof ConcurrentUpdateError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }
  console.error(error);
  return NextResponse.json({ error: 'Something went wrong on our side.' }, { status: 500 });
}

/** Read a JSON body without throwing; invalid JSON becomes null, which Zod then rejects. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
