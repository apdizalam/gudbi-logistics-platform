// Real-time layer (Phase 07; doc 12 "Realtime events"; SEC-08, NFR-04).
//
// Every connection authenticates with the access token in the handshake (`auth: { token }`) and
// is closed when that token expires; the client reconnects with a fresh one. Rooms:
//   user:{id}        every socket of a user (their own deliveries' status changes)
//   company:{id}     dashboards, after `join:company` (Company Admin or Staff only)
//   delivery:{id}    after `join:delivery`, authorized exactly like GET /deliveries/{id}
// REST stays the source of truth: clients reload on reconnect, so nothing is lost when a
// socket drops (NFR-04).
import type { Server as HttpServer } from 'node:http';
import { decodeJwt } from 'jose';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import type { AuthService } from '../modules/auth/auth.service.js';
import type { Caller, DeliveriesService } from '../modules/deliveries/deliveries.service.js';
import { locationSchema } from '../modules/tracking/tracking.schemas.js';
import type { TrackingService } from '../modules/tracking/tracking.service.js';
import type { AuthContext, TenantContext } from '../types/request.js';
import { AppError } from '../utils/appError.js';
import { logger } from '../utils/logger.js';

const FINAL = new Set(['DELIVERED', 'FAILED', 'CANCELLED']);

type Ack = (
  result: { ok: true; [k: string]: unknown } | { ok: false; code: string; message: string },
) => void;

interface SocketData {
  auth: AuthContext;
}

/** The company a socket acts for, from its one ACTIVE membership (as requireCompanyRole). */
function tenantOf(auth: AuthContext, roles: TenantContext['role'][]): TenantContext | null {
  if (auth.memberships.length !== 1) return null;
  const m = auth.memberships[0]!;
  if (m.companyStatus !== 'ACTIVE' || !roles.includes(m.role)) return null;
  return { companyId: m.companyId, role: m.role };
}

/** The caller as the deliveries service knows it (customers, or a company's people). */
function callerOf(auth: AuthContext): Caller | null {
  if (auth.platformRole === 'CUSTOMER' && auth.memberships.length === 0)
    return { kind: 'customer', userId: auth.userId };
  const tenant = tenantOf(auth, ['COMPANY_ADMIN', 'COMPANY_STAFF', 'DRIVER']);
  return tenant ? { kind: 'company', userId: auth.userId, ...tenant } : null;
}

function failure(err: unknown) {
  if (err instanceof AppError) return { ok: false as const, code: err.code, message: err.message };
  if (err instanceof z.ZodError)
    return {
      ok: false as const,
      code: 'VALIDATION_ERROR',
      message: 'Some fields are missing or invalid',
    };
  logger.error({ err: err instanceof Error ? err.message : String(err) }, 'Socket handler failed');
  return { ok: false as const, code: 'INTERNAL', message: 'Something went wrong' };
}

/** Runs a handler and answers its ack; a missing ack is fine. */
function handle(ack: unknown, run: () => Promise<Record<string, unknown>>) {
  const reply: Ack = typeof ack === 'function' ? (ack as Ack) : () => undefined;
  run().then(
    (result) => reply({ ok: true, ...result }),
    (err: unknown) => reply(failure(err)),
  );
}

export interface RealtimeDeps {
  auth: AuthService;
  deliveries: DeliveriesService;
  tracking: TrackingService;
  corsOrigins: string[];
}

export function createRealtime(server: HttpServer, deps: RealtimeDeps) {
  const io = new Server<
    Record<string, never>,
    Record<string, never>,
    Record<string, never>,
    SocketData
  >(server, {
    serveClient: false,
    cors: { origin: deps.corsOrigins.length ? deps.corsOrigins : false },
    // Small messages only: a location fix or a room join.
    maxHttpBufferSize: 10_000,
  });

  // SEC-08: no token, no connection.
  io.use((socket, next) => {
    const token: unknown = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !/^[A-Za-z0-9._-]+$/.test(token))
      return next(new Error('UNAUTHENTICATED'));
    deps.auth
      .resolveAccessToken(token)
      .then((ctx) => {
        if (!ctx) return next(new Error('UNAUTHENTICATED'));
        if (ctx.mustChangePassword) return next(new Error('PASSWORD_CHANGE_REQUIRED'));
        socket.data.auth = ctx;
        // Close the socket when the token expires; the client reconnects with a new one.
        const exp = decodeJwt(token).exp;
        if (exp) {
          const timer = setTimeout(
            () => socket.disconnect(true),
            Math.max(0, exp * 1000 - Date.now()),
          );
          timer.unref();
          socket.once('disconnect', () => clearTimeout(timer));
        }
        next();
      })
      .catch(() => next(new Error('UNAUTHENTICATED')));
  });

  io.on('connection', (socket: Socket) => {
    const auth = (socket.data as SocketData).auth;
    void socket.join(`user:${auth.userId}`);

    socket.on('join:company', (...args: unknown[]) => {
      handle(args.at(-1), async () => {
        const tenant = tenantOf(auth, ['COMPANY_ADMIN', 'COMPANY_STAFF']);
        if (!tenant) throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this');
        await socket.join(`company:${tenant.companyId}`);
        return { companyId: tenant.companyId };
      });
    });

    socket.on('join:delivery', (payload: unknown, ack: unknown) => {
      handle(ack, async () => {
        const { deliveryId } = z.object({ deliveryId: z.uuid() }).parse(payload);
        const who = callerOf(auth);
        if (!who) throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this');
        // The same rule as GET /deliveries/{id}: 404 for anything the caller may not see.
        const delivery = await deps.deliveries.get(who, deliveryId);
        await socket.join(`delivery:${deliveryId}`);
        return { deliveryId, status: delivery.status };
      });
    });

    socket.on('leave:delivery', (payload: unknown, ack: unknown) => {
      handle(ack, async () => {
        const { deliveryId } = z.object({ deliveryId: z.uuid() }).parse(payload);
        await socket.leave(`delivery:${deliveryId}`);
        return {};
      });
    });

    socket.on('driver:location', (payload: unknown, ack: unknown) => {
      handle(ack, async () => {
        const tenant = tenantOf(auth, ['DRIVER']);
        if (!tenant) throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this');
        const input = locationSchema.parse(payload);
        const update = await deps.tracking.ingest(tenant, auth.userId, input);
        return { recordedAt: update.recordedAt };
      });
    });
  });

  // Status changes, after commit: the delivery's room, its company, its customer and driver.
  const offChange = deps.deliveries.onChange((change) => {
    const payload = {
      deliveryId: change.deliveryId,
      trackingCode: change.trackingCode,
      from: change.from,
      status: change.status,
      at: change.at,
    };
    let target = io.to(`delivery:${change.deliveryId}`).to(`company:${change.companyId}`);
    if (change.customerId) target = target.to(`user:${change.customerId}`);
    if (change.driverUserId) target = target.to(`user:${change.driverUserId}`);
    target.emit('delivery:status', payload);
    // PRV-02: once it ends, nobody keeps following it.
    if (FINAL.has(change.status))
      io.in(`delivery:${change.deliveryId}`).socketsLeave(`delivery:${change.deliveryId}`);
  });

  // Positions: the delivery's followers see their driver; the company sees its fleet.
  const offLocation = deps.tracking.onLocation((u) => {
    const point = { lat: u.lat, lng: u.lng, heading: u.heading, recordedAt: u.recordedAt };
    io.to(`delivery:${u.deliveryId}`).emit('delivery:location', {
      deliveryId: u.deliveryId,
      ...point,
    });
    io.to(`company:${u.companyId}`).emit('fleet:location', {
      driverId: u.driverId,
      deliveryId: u.deliveryId,
      ...point,
    });
  });

  return {
    io,
    close: () =>
      new Promise<void>((resolve) => {
        offChange();
        offLocation();
        void io.close(() => resolve());
      }),
  };
}

export type Realtime = ReturnType<typeof createRealtime>;
