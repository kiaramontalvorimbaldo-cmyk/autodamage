import { expect, test } from '@playwright/test';

/**
 * Pruebas de Caja Negra (Black-Box E2E & HTTP API)
 * Evalúan el sistema compilado únicamente mediante entradas y salidas externas
 * (peticiones HTTP, códigos de estado, redirecciones y DOM), sin acoplarse a módulos internos.
 */
test.describe('Caja Negra - Flujo público y control de acceso', () => {
  test('carga login y registro sin errores de ejecución', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const resLogin = await page.goto('/login');
    expect(resLogin?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();

    const resReg = await page.goto('/registro');
    expect(resReg?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('bloquea portales privados sin sesión redirigiendo a /login', async ({ page }) => {
    for (const ruta of ['/asegurado', '/perito', '/taller', '/admin']) {
      await page.goto(ruta);
      await expect(page).toHaveURL(/\/login/);
    }
  });
});

test.describe('Caja Negra - Contratos HTTP de API', () => {
  test('GET /api/health responde estado operativo', async ({ request }) => {
  const res = await request.get('/api/health');
  expect([200, 503]).toContain(res.status());
  const body = await res.json();
  expect(body).toHaveProperty('status');
  expect(body).toHaveProperty('db');
  });

  test('POST /api/auth/login rechaza payload inválido o credenciales incorrectas', async ({
    request,
  }) => {
    const resInvalido = await request.post('/api/auth/login', {
      data: { email: 'no-es-correo', password: '123' },
    });
    expect([400, 401, 422]).toContain(resInvalido.status());

    const resNoAutorizado = await request.post('/api/auth/login', {
      data: { email: 'usuario.inexistente@autodamage.test', password: 'Password123!' },
    });
    expect([400, 401]).toContain(resNoAutorizado.status());
  });

  test('POST /api/auth/registro valida estructura de entrada', async ({ request }) => {
    const res = await request.post('/api/auth/registro', {
      data: { nombreCompleto: 'A', email: 'invalido', password: '123' },
    });
    expect([400, 422]).toContain(res.status());
  });

  test('endpoints protegidos /api/siniestros y /api/vehiculos exigen autenticación', async ({
    request,
  }) => {
    const resSiniestros = await request.get('/api/siniestros');
    expect([401, 403]).toContain(resSiniestros.status());

    const resVehiculos = await request.get('/api/vehiculos');
    expect([401, 403]).toContain(resVehiculos.status());
  });
});
