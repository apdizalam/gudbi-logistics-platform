// SEC-05: the context Row-Level Security reads. Settings are transaction-local
// (set_config(..., true) = SET LOCAL), so they end with the transaction and can never leak into
// another request that reuses the pooled connection.
import type pg from 'pg';

export interface DbScope {
  /** The tenant the work is for; tenant tables show only its rows. */
  companyId?: string | null;
  /** The signed-in user; lets them see their own memberships in any company. */
  userId?: string | null;
}

/** Sets the scope for the rest of the current transaction (call after BEGIN). */
export async function setScope(client: pg.PoolClient, scope: DbScope): Promise<void> {
  await client.query(
    `SELECT set_config('app.company_id', $1, true), set_config('app.user_id', $2, true)`,
    [scope.companyId ?? '', scope.userId ?? ''],
  );
}

/** Runs `work` in one transaction with the given scope; rolls back if it throws. */
export async function withScope<T>(
  pool: pg.Pool,
  scope: DbScope,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setScope(client, scope);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
