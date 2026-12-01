import { eq } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { db, isPostgresConfigured } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { verifySessionToken } from '../lib/security.ts';
import type { UserRole } from '../types/dbms.ts';

export interface AuthenticatedDbUser {
  user_id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  id_number?: string;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedDbUser;
}

export function requirePostgres(res: Response): boolean {
  if (!isPostgresConfigured()) {
    res.status(503).json({
      code: 'POSTGRES_NOT_CONFIGURED',
      error:
        'Supabase PostgreSQL connection variables (SUPABASE_DB_URL or SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME) are not configured on the server.',
    });
    return false;
  }
  return true;
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!requirePostgres(res)) return;

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing bearer token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
      return;
    }

    const [dbUser] = await db
      .select()
      .from(users)
      .where(eq(users.userId, session.userId))
      .limit(1);

    if (!dbUser) {
      res.status(401).json({ error: 'Unauthorized: Account not found' });
      return;
    }

    req.authUser = {
      user_id: dbUser.userId,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role as UserRole,
      department: dbUser.department,
      id_number: dbUser.idNumber ?? undefined,
    };
    next();
  } catch (err) {
    console.error('Authentication check failed:', err);
    res.status(500).json({ error: 'Authentication verification failed.' });
  }
}
