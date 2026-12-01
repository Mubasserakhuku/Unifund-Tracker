import dotenv from 'dotenv';
dotenv.config({ override: true });
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { isPostgresConfigured } from './src/db/index.ts';
import {
  actOnProposalRecord,
  authenticatePortalLogin,
  createProposalRecord,
  deleteDraftProposalRecord,
  DomainError,
  getBootstrapSnapshot,
  getUserById,
  markAllNotificationsReadRecord,
  markNotificationReadRecord,
  resubmitProposalRecord,
  submitDraftRecord,
  testDatabaseConnectivity,
  toggleIgnoreStageRecord,
  updateDraftProposalRecord,
  type ProposalInputPayload,
} from './src/db/repository.ts';
import { signSessionToken } from './src/lib/security.ts';
import { type AuthRequest, requireAuth, requirePostgres } from './src/middleware/auth.ts';
import type { ApprovalAction, ProposalCategory } from './src/types/dbms.ts';

const VALID_CATEGORIES = new Set<ProposalCategory>(['Event', 'Research', 'Club', 'Lab', 'Other']);
const VALID_ACTIONS = new Set<ApprovalAction>(['approve', 'revision', 'reject']);

function parseProposalPayload(body: unknown): ProposalInputPayload {
  const b = (body ?? {}) as Record<string, unknown>;
  const title = typeof b.title === 'string' ? b.title.trim() : '';
  const department = typeof b.department === 'string' ? b.department.trim() : '';
  const description = typeof b.description === 'string' ? b.description.trim() : '';
  const requestedAmount = Number(b.requested_amount);
  const category = typeof b.category === 'string' ? (b.category as ProposalCategory) : 'Other';
  const fileName = typeof b.file_name === 'string' ? b.file_name.trim() : '';
  const rawItems = Array.isArray(b.items) ? b.items : [];
  const rawStages = Array.isArray(b.required_stages) ? b.required_stages : undefined;

  if (!title) throw new DomainError(400, 'Proposal title is required.');
  if (!department) throw new DomainError(400, 'Department is required.');
  if (!description) throw new DomainError(400, 'Proposal description is required.');
  if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
    throw new DomainError(400, 'Requested amount must be greater than 0.');
  }
  if (!VALID_CATEGORIES.has(category)) {
    throw new DomainError(400, 'Invalid proposal category.');
  }

  const items = rawItems
    .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
    .map((it, idx) => ({
      item_id: typeof it.item_id === 'string' ? it.item_id : `ITM-${idx}`,
      item_name: typeof it.item_name === 'string' ? it.item_name : '',
      qty: Math.max(1, Math.round(Number(it.qty) || 1)),
      unit_cost: Math.max(0, Math.round(Number(it.unit_cost) || 0)),
    }));

  const requiredStages = rawStages
    ?.map((s) => Number(s))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 5);

  return {
    title,
    department,
    description,
    requested_amount: Math.round(requestedAmount),
    category,
    file_name: fileName || 'proposal_v1.pdf',
    items,
    required_stages: requiredStages,
  };
}

function sendError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof DomainError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error(fallbackMessage, error);
  res.status(500).json({ error: fallbackMessage });
}

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Liveness & database status
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      databaseProvider: 'supabase',
      postgresConfigured: isPostgresConfigured(),
      demoRoleSwitchAllowed:
        process.env.ALLOW_DEMO_ROLE_SWITCH === 'true' || !isProd,
    });
  });

  app.get('/api/health/db', async (_req: Request, res: Response) => {
    if (!requirePostgres(res)) return;
    try {
      const status = await testDatabaseConnectivity();
      res.json({
        ok: true,
        provider: 'supabase',
        schemaReady: status.tablesCount >= 8,
        ...status,
      });
    } catch (error) {
      sendError(res, error, 'Database connectivity check failed.');
    }
  });

  // Portal login (Student / Teacher / Admin) -> returns user + HMAC bearer token
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    if (!requirePostgres(res)) return;
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const portalType = body.portalType;
      if (portalType !== 'student' && portalType !== 'teacher' && portalType !== 'admin') {
        throw new DomainError(400, 'Invalid portalType.');
      }

      const user = await authenticatePortalLogin({
        portalType,
        studentName: typeof body.studentName === 'string' ? body.studentName : undefined,
        idNumber: typeof body.idNumber === 'string' ? body.idNumber : undefined,
        teacherName: typeof body.teacherName === 'string' ? body.teacherName : undefined,
        department: typeof body.department === 'string' ? body.department : undefined,
        email: typeof body.email === 'string' ? body.email : undefined,
        password: typeof body.password === 'string' ? body.password : undefined,
        adminRole: typeof body.adminRole === 'string' ? (body.adminRole as never) : undefined,
      });

      const token = signSessionToken(user.user_id, user.role);
      res.json({ user, token });
    } catch (error) {
      sendError(res, error, 'Authentication failed.');
    }
  });

  // Switch active role (enabled for central admin or when ALLOW_DEMO_ROLE_SWITCH=true / non-prod)
  app.post('/api/auth/switch-role', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const allowed =
        process.env.ALLOW_DEMO_ROLE_SWITCH === 'true' ||
        !isProd ||
        req.authUser?.role === 'admin';
      if (!allowed) {
        throw new DomainError(403, 'Role switching is disabled in production.');
      }

      const targetUserId =
        typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
      if (!targetUserId) {
        throw new DomainError(400, 'userId is required.');
      }

      const targetUser = await getUserById(targetUserId);
      if (!targetUser) {
        throw new DomainError(404, 'Target account not found.');
      }

      const token = signSessionToken(targetUser.user_id, targetUser.role);
      res.json({ user: targetUser, token });
    } catch (error) {
      sendError(res, error, 'Failed to switch active role.');
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  // Bootstrap full authorized workspace snapshot
  app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const snapshot = await getBootstrapSnapshot(req.authUser!);
      res.json(snapshot);
    } catch (error) {
      sendError(res, error, 'Failed to load workspace data.');
    }
  });

  // Proposals CRUD
  app.get('/api/proposals', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const snapshot = await getBootstrapSnapshot(req.authUser!);
      res.json({ proposals: snapshot.proposals });
    } catch (error) {
      sendError(res, error, 'Failed to list proposals.');
    }
  });

  app.post('/api/proposals', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const submitImmediately = Boolean(req.body?.submitImmediately);
      const input = parseProposalPayload(req.body);
      const proposal = await createProposalRecord(req.authUser!, input, submitImmediately);
      res.status(201).json({ proposal });
    } catch (error) {
      sendError(res, error, 'Failed to create proposal.');
    }
  });

  app.put('/api/proposals/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const input = parseProposalPayload(req.body);
      const proposal = await updateDraftProposalRecord(req.authUser!, String(req.params.id), input);
      res.json({ proposal });
    } catch (error) {
      sendError(res, error, 'Failed to update draft proposal.');
    }
  });

  app.delete('/api/proposals/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      await deleteDraftProposalRecord(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      sendError(res, error, 'Failed to delete draft proposal.');
    }
  });

  app.post('/api/proposals/:id/submit', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const proposal = await submitDraftRecord(req.authUser!, String(req.params.id));
      res.json({ proposal });
    } catch (error) {
      sendError(res, error, 'Failed to submit draft.');
    }
  });

  app.post('/api/proposals/:id/resubmit', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const input = parseProposalPayload(req.body);
      const proposal = await resubmitProposalRecord(req.authUser!, String(req.params.id), input);
      res.json({ proposal });
    } catch (error) {
      sendError(res, error, 'Failed to resubmit proposal.');
    }
  });

  app.post('/api/proposals/:id/action', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const action = req.body?.action as ApprovalAction;
      if (!VALID_ACTIONS.has(action)) {
        throw new DomainError(400, 'Invalid approval action.');
      }
      const comment = typeof req.body?.comment === 'string' ? req.body.comment : '';
      const allocatedAmount =
        req.body?.allocatedAmount !== undefined ? Number(req.body.allocatedAmount) : undefined;
      const proposal = await actOnProposalRecord(
        req.authUser!,
        String(req.params.id),
        action,
        comment,
        allocatedAmount
      );
      res.json({ proposal });
    } catch (error) {
      sendError(res, error, 'Failed to process approval action.');
    }
  });

  app.post('/api/proposals/:id/toggle-stage', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const stageId = Number(req.body?.stageId);
      if (!Number.isInteger(stageId) || stageId < 1 || stageId > 5) {
        throw new DomainError(400, 'Valid stageId (1-5) is required.');
      }
      const proposal = await toggleIgnoreStageRecord(req.authUser!, String(req.params.id), stageId);
      res.json({ proposal });
    } catch (error) {
      sendError(res, error, 'Failed to update approval stages.');
    }
  });

  // Notifications
  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      await markNotificationReadRecord(req.authUser!, String(req.params.id));
      res.json({ ok: true });
    } catch (error) {
      sendError(res, error, 'Failed to update notification.');
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      await markAllNotificationsReadRecord(req.authUser!);
      res.json({ ok: true });
    } catch (error) {
      sendError(res, error, 'Failed to update notifications.');
    }
  });

  // Frontend serving: Vite middleware in dev, compiled dist/ in production Cloud Run
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`UniFund Tracker server listening on port ${port} (${isProd ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
