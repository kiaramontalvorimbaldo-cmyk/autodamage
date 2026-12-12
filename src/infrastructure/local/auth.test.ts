import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('./database', () => ({
  localPool: () => ({ query: mocks.query }),
  transaction: vi.fn(),
}));

import { loginLocal, passwordHash } from './auth';

describe('Inicio de sesión local', () => {
  beforeEach(() => {
    mocks.query.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('crea una sesión en dos consultas y conserva las validaciones de cuenta', async () => {
    const hash = await passwordHash('ClaveDePrueba123!');
    mocks.query
      .mockResolvedValueOnce({
        rows: [{ intentos: 1, id: 'usuario-1', rol: 'ASEGURADO', password_hash: hash }],
      })
      .mockResolvedValueOnce({ rows: [{ usuarioId: 'usuario-1', rol: 'ASEGURADO' }] });

    const response = await loginLocal('ana@example.test', 'ClaveDePrueba123!');

    expect(response.status).toBe(200);
    expect(response.cookies.get('autodamage_session')?.value).toMatch(/^[a-zA-Z0-9_-]{43}$/);
    expect(await response.json()).toMatchObject({ ok: true, userId: 'usuario-1' });
    expect(mocks.query).toHaveBeenCalledTimes(2);
    expect(mocks.query.mock.calls[0][0]).toContain('LEFT JOIN LATERAL');
    expect(mocks.query.mock.calls[0][0]).toContain('acceso.intentos <= 10');

    const sessionQuery = mocks.query.mock.calls[1][0] as string;
    expect(sessionQuery).toContain('u.activo');
    expect(sessionQuery).toContain("u.rol<>'PERITO'");
    expect(sessionQuery).toContain("u.rol<>'TALLER'");
    expect(sessionQuery).toContain("u.rol='ASEGURADO'");
    expect(sessionQuery).toContain('DELETE FROM intentos_acceso');
    expect(sessionQuery).toContain('EXISTS(SELECT 1 FROM creada)');
  });

  it('bloquea el acceso antes de verificar la contraseña y consultar la cuenta', async () => {
    mocks.query.mockResolvedValueOnce({
      rows: [{ intentos: 11, id: null, rol: null, password_hash: null }],
    });

    await expect(loginLocal('ana@example.test', 'incorrecta')).rejects.toMatchObject({
      code: 'DEMASIADOS_INTENTOS',
      status: 429,
    });
    expect(mocks.query).toHaveBeenCalledOnce();
  });

  it('rechaza credenciales inválidas sin crear una sesión', async () => {
    const hash = await passwordHash('ClaveDePrueba123!');
    mocks.query.mockResolvedValueOnce({
      rows: [{ intentos: 1, id: 'usuario-1', rol: 'ASEGURADO', password_hash: hash }],
    });

    await expect(loginLocal('ana@example.test', 'incorrecta')).rejects.toMatchObject({
      code: 'CREDENCIALES_INVALIDAS',
      status: 401,
    });
    expect(mocks.query).toHaveBeenCalledOnce();
  });

  it('no admite roles distintos de asegurado desde el cliente Android', async () => {
    const hash = await passwordHash('ClaveDePrueba123!');
    mocks.query.mockResolvedValueOnce({
      rows: [{ intentos: 1, id: 'usuario-1', rol: 'ADMIN', password_hash: hash }],
    });

    await expect(loginLocal('admin@example.test', 'ClaveDePrueba123!', true)).rejects.toMatchObject(
      { code: 'ROL_NO_ADMITIDO', status: 403 },
    );
    expect(mocks.query).toHaveBeenCalledOnce();
  });

  it('no crea sesión para una cuenta inactiva o con perfil laboral no habilitado', async () => {
    const hash = await passwordHash('ClaveDePrueba123!');
    mocks.query
      .mockResolvedValueOnce({
        rows: [{ intentos: 1, id: 'usuario-1', rol: 'PERITO', password_hash: hash }],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(loginLocal('perito@example.test', 'ClaveDePrueba123!')).rejects.toMatchObject({
      code: 'NO_AUTENTICADO',
      status: 401,
    });
    expect(mocks.query).toHaveBeenCalledTimes(2);
  });
});
