import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
const local = {
  APP_ORIGIN: 'http://localhost:3000',
  NEXT_PUBLIC_SUPABASE_URL: 'https://test.example',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_teste',
}
const configured = {
  ...local,
  GOOGLE_CLIENT_ID: 'teste.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'somente-teste',
  DRIVE_COOKIE_SECRET: Buffer.alloc(32, 8).toString('base64url'),
  NEXT_PUBLIC_GOOGLE_APP_ID: '123456',
  NEXT_PUBLIC_GOOGLE_PICKER_KEY: 'picker-de-teste',
}
function run(input: Record<string, string>, ...flags: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'mycasts-test-config-'))
  try {
    writeFileSync(
      join(dir, '.env.local'),
      Object.entries(input)
        .map(([k, v]) => k + '=' + v)
        .join('\n'),
    )
    const p = spawnSync(process.execPath, [resolve('scripts/check-config.mjs'), ...flags], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 12000,
      env: { SystemRoot: process.env.SystemRoot, Path: process.env.Path, NODE_ENV: 'production' },
    })
    const output = p.stdout + p.stderr
    for (const secret of Object.values(input).filter((s) => s.length >= 6))
      expect(output).not.toContain(secret)
    return { output, code: p.status }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
describe('conferência local sem divulgar a configuração', () => {
  it('permite a biblioteca privada sem Google e identifica as pendências do Drive', () => {
    const r = run(local)
    expect(r.code).toBe(0)
    expect(r.output).toContain('GOOGLE_CLIENT_ID')
    expect(run(local, '--drive').code).toBe(1)
  })
  it('confere as duas conexões sem fazer requisições e distingue a hospedagem do ambiente local', () => {
    expect(run(configured, '--drive').code).toBe(0)
    expect(run(configured, '--hosted').code).toBe(1)
    expect(
      run({ ...configured, APP_ORIGIN: 'https://privado.example' }, '--hosted', '--drive').code,
    ).toBe(0)
  })
  it('sinaliza segredo indevido na parte pública, URL inválida e modo incorreto', () => {
    const r = run({
      ...configured,
      APP_ORIGIN: 'https://invalid.example/privado',
      NEXT_PUBLIC_DEMO: 'true',
      NEXT_PUBLIC_GOOGLE_PICKER_KEY: configured.GOOGLE_CLIENT_SECRET,
      OWNER_USER_ID: 'id-invalido',
    })
    expect(r.code).toBe(1)
    for (const text of ['segredo', 'APP_ORIGIN', 'NEXT_PUBLIC_DEMO', 'OWNER_USER_ID'])
      expect(r.output).toContain(text)
  })
  it('recusa os exemplos e a chave curta sem apresentar os valores', () => {
    const r = run(
      {
        ...configured,
        DRIVE_COOKIE_SECRET: 'curtissima',
        NEXT_PUBLIC_GOOGLE_APP_ID: 'nome-projeto',
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_substitua',
      },
      '--drive',
    )
    expect(r.code).toBe(1)
    for (const text of [
      'DRIVE_COOKIE_SECRET',
      'NEXT_PUBLIC_GOOGLE_APP_ID',
      'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    ])
      expect(r.output).toContain(text)
  })
})
