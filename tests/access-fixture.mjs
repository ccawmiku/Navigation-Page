import { generateKeyPair, SignJWT, exportJWK } from 'jose'
import { Response } from 'miniflare'

const issuer = 'https://ccawnas.cloudflareaccess.com'
const audience = 'bf2bf154f68c4624fe51b58919d4930d201d9e022dc551a19801444282d6858c'
const { privateKey, publicKey } = await generateKeyPair('RS256')
const jwk = await exportJWK(publicKey)
export function assertion(aud = audience, expiry = '5m') {
  return new SignJWT({ sub: 'test-user' }).setProtectedHeader({ alg: 'RS256' })
    .setIssuer(issuer).setAudience(aud).setExpirationTime(expiry).sign(privateKey)
}
export const withAccess = outbound => request => {
  if (request.url === issuer + '/cdn-cgi/access/certs') return Response.json({ keys: [jwk] })
  return outbound(request)
}
