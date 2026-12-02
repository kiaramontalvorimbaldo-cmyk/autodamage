import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.SUPABASE_TEST_URL ?? '';
const parsedUrl = url ? new URL(url) : undefined;
if (
  url &&
  (!parsedUrl ||
    !['postgres:', 'postgresql:'].includes(parsedUrl.protocol) ||
    parsedUrl.hostname !== '127.0.0.1')
) {
  throw new Error('SUPABASE_TEST_URL debe apuntar a PostgreSQL local en 127.0.0.1.');
}

const pool = new Pool({
  connectionString: url || 'postgresql://127.0.0.1:1/autodamage_rls_not_configured',
});
const ids = {
  insured: '10000000-0000-4000-8000-000000000001',
  otherInsured: '10000000-0000-4000-8000-000000000002',
  workshop: '10000000-0000-4000-8000-000000000003',
  insuredVehicle: '20000000-0000-4000-8000-000000000001',
  otherVehicle: '20000000-0000-4000-8000-000000000002',
  insuredClaim: '30000000-0000-4000-8000-000000000001',
  otherClaim: '30000000-0000-4000-8000-000000000002',
};

async function asRole<T>(
  role: 'authenticated' | 'service_role',
  subject: string,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL ROLE ${role}`);
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [subject]);
    return await operation(client);
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
  }
}

describe.skipIf(!url)('Políticas RLS en PostgreSQL local aislado', () => {
  beforeAll(async () => {
    await pool.query(
      `INSERT INTO auth.users (id, email) VALUES
        ($1, 'asegurado-rls@ci.example'),
        ($2, 'otro-asegurado-rls@ci.example'),
        ($3, 'taller-rls@ci.example')`,
      [ids.insured, ids.otherInsured, ids.workshop],
    );
    await pool.query("UPDATE public.usuarios SET rol = 'TALLER' WHERE id = $1", [ids.workshop]);
    await pool.query(
      `INSERT INTO public.vehiculos (id, asegurado_id, matricula, marca, modelo, numero_poliza)
       VALUES
        ($1, $3, 'RLS-OWN', 'Marca', 'Modelo', 'POL-RLS-OWN'),
        ($2, $4, 'RLS-OTHER', 'Marca', 'Modelo', 'POL-RLS-OTHER')`,
      [ids.insuredVehicle, ids.otherVehicle, ids.insured, ids.otherInsured],
    );
    await pool.query(
      `INSERT INTO public.siniestros (id, asegurado_id, vehiculo_id, fecha_incidente, latitud, longitud)
       VALUES
        ($1, $3, $5, now(), 0, 0),
        ($2, $4, $6, now(), 0, 0)`,
      [
        ids.insuredClaim,
        ids.otherClaim,
        ids.insured,
        ids.otherInsured,
        ids.insuredVehicle,
        ids.otherVehicle,
      ],
    );
    await pool.query('INSERT INTO public.inspecciones_periciales (siniestro_id) VALUES ($1)', [
      ids.insuredClaim,
    ]);
    await pool.query(
      `INSERT INTO public.audit_log (entidad, entidad_id, accion, actor_tipo)
       VALUES ('siniestros', $1, 'CI_RLS', 'SISTEMA')`,
      [ids.insuredClaim],
    );
  }, 15_000);

  afterAll(async () => {
    await pool.end();
  });

  it('un asegurado solo ve sus propios siniestros', async () => {
    const result = await asRole('authenticated', ids.insured, (client) =>
      client.query('SELECT id FROM public.siniestros ORDER BY id'),
    );
    expect(result.rows.map((row) => row.id)).toEqual([ids.insuredClaim]);
  });

  it('un taller no puede leer inspecciones_periciales', async () => {
    const result = await asRole('authenticated', ids.workshop, (client) =>
      client.query('SELECT id FROM public.inspecciones_periciales'),
    );
    expect(result.rows).toHaveLength(0);
  });

  it('audit_log rechaza UPDATE por inmutabilidad', async () => {
    await expect(
      asRole('service_role', ids.insured, (client) =>
        client.query("UPDATE public.audit_log SET accion = 'ALTERADO' WHERE entidad_id = $1", [
          ids.insuredClaim,
        ]),
      ),
    ).rejects.toThrow(/inmutable/i);
  });
});
