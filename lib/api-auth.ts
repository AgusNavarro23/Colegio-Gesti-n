import { NextRequest, NextResponse } from 'next/server';
import { JWTPayload } from '@/lib/jwt';
import { getUserFromRequest } from '@/lib/get-user';

export interface AuthenticatedRequest extends NextRequest {
  user?: JWTPayload;
}

export function requireAuth(
  request: NextRequest,
  allowedRoles?: string[]
): { user: JWTPayload } | { error: NextResponse } {
  const user = getUserFromRequest(request);
  if (!user) {
    return {
      error: NextResponse.json(
        { error: 'No autenticado. Token valido requerido.' },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return {
      error: NextResponse.json(
        { error: 'No autorizado. Rol insuficiente.' },
        { status: 403 }
      ),
    };
  }

  return { user };
}

export function withAuth<TContext = unknown>(
  handler: (request: NextRequest, user: JWTPayload, context: TContext) => Promise<NextResponse>
) {
  return async function (request: NextRequest, context: TContext) {
    const auth = requireAuth(request);
    if ('error' in auth) return auth.error;
    return handler(request, auth.user, context);
  };
}

export function withRole<TContext = unknown>(allowedRoles: string[]) {
  return function (
    handler: (request: NextRequest, user: JWTPayload, context: TContext) => Promise<NextResponse>
  ) {
    return async function (request: NextRequest, context: TContext) {
      const auth = requireAuth(request, allowedRoles);
      if ('error' in auth) return auth.error;
      return handler(request, auth.user, context);
    };
  };
}
