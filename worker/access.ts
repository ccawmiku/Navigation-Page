import { createRemoteJWKSet, jwtVerify } from 'jose'

const issuer = 'https://ccawnas.cloudflareaccess.com'
const audience = 'bf2bf154f68c4624fe51b58919d4930d201d9e022dc551a19801444282d6858c'
const keys = createRemoteJWKSet(new URL(issuer + '/cdn-cgi/access/certs'))
export async function authenticated(request: Request): Promise<boolean> {
  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  if (!token) return false
  try {
    await jwtVerify(token, keys, { issuer, audience, algorithms: ['RS256'] })
    return true
  } catch { return false }
}
