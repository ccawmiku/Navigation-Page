import { describe, it, expect, vi } from 'vitest'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'

const issuer = 'https://ccawnas.cloudflareaccess.com'
const audience = 'bf2bf154f68c4624fe51b58919d4930d201d9e022dc551a19801444282d6858c'
describe('Access assertion verification', () => {
  it('accepts only a signed, unexpired assertion for this app', async () => {
    const pair = await generateKeyPair('RS256', { extractable: true })
    const jwk = { ...await exportJWK(pair.publicKey), kid: 'fixture', alg: 'RS256', use: 'sig' }
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ keys: [jwk] })))
    const { authenticated } = await import('../../worker/access')
    const token = (aud: string, email: string, expiry: string) => new SignJWT({ email })
      .setProtectedHeader({ alg: 'RS256', kid: 'fixture' }).setIssuer(issuer)
      .setAudience(aud).setIssuedAt().setExpirationTime(expiry).sign(pair.privateKey)
    const req = (jwt: string) => new Request('https://index.onya.cc/api/dashboard', { headers: { 'Cf-Access-Jwt-Assertion': jwt } })
    expect(await authenticated(req(await token(audience, 'owner@example.test', '1h')))).toBe(true)
    expect(await authenticated(req(await token('wrong-audience', 'owner@example.test', '1h')))).toBe(false)
    expect(await authenticated(req(await token(audience, 'owner@example.test', '-1h')))).toBe(false)
    expect(await authenticated(req('forged'))).toBe(false)
    vi.unstubAllGlobals()
  })
})
