import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LoginPage from '@/app/(auth)/login/page';

const state = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  fetch: vi.fn(),
  error: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: state.replace, refresh: state.refresh }),
}));
vi.mock('sonner', () => ({ toast: { error: state.error } }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', state.fetch);
});

afterEach(() => vi.unstubAllGlobals());

it('navega y actualiza la sesión del portal con un único envío', async () => {
  state.fetch.mockResolvedValue(
    new Response(JSON.stringify({ destino: '/asegurado' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText('Correo electrónico'), {
    target: { value: 'ana@example.test' },
  });
  fireEvent.change(screen.getByLabelText('Contraseña'), {
    target: { value: 'SoloPruebas123!' },
  });

  fireEvent.submit(screen.getByRole('button', { name: 'Entrar' }).closest('form')!);

  await waitFor(() => expect(state.replace).toHaveBeenCalledWith('/asegurado'));
  expect(state.fetch).toHaveBeenCalledOnce();
  expect(state.refresh).toHaveBeenCalledOnce();
});
