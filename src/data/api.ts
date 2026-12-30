import { UserError } from '@/core/format'
export async function post<T = unknown>(
  path: string,
  body: unknown = {},
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch('/api/' + path, {
    method: 'POST',
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'X-MyCasts': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const msg =
      path === 'auth' && res.status === 401
        ? 'E-mail ou senha inválidos.'
        : (
            {
              400: 'Verifique os dados informados.',
              401: 'Sua autorização expirou. Entre novamente.',
              403: 'Esta conta não está autorizada.',
              413: 'Arquivo muito grande.',
              404: 'O arquivo ou feed não está disponível.',
              416: 'O servidor não oferece leitura por trechos para este áudio.',
              422: 'Endereço inválido ou conteúdo incompatível.',
              429: 'Muitas tentativas. Aguarde alguns minutos.',
              503: 'Serviço indisponível. Confira a configuração e tente novamente.',
            } as Record<number, string>
          )[res.status]
    throw new UserError(msg || 'Não foi possível concluir a operação.')
  }
  return res.json()
}
