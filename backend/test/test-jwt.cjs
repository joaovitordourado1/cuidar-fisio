const { createHash } = require('node:crypto');
const { JwtService } = require('@nestjs/jwt');

/**
 * Estende um JWT já emitido pelo /auth/login apenas em testes de integração
 * que avançam t.mock.timers vários dias/meses no futuro.
 */
async function extendTestJwt(app, prisma, originalToken) {
  const jwtService = app.get(JwtService);
  const decoded = JSON.parse(
    Buffer.from(originalToken.split('.')[1], 'base64url').toString('utf8'),
  );
  const longLivedToken = await jwtService.signAsync(
    {
      sub: decoded.sub,
      jti: decoded.jti,
      username: decoded.username,
      role: decoded.role,
    },
    {
      algorithm: 'HS256',
      expiresIn: '10y',
      issuer: decoded.iss,
      audience: decoded.aud,
    },
  );
  await prisma.authSession.update({
    where: { id: decoded.jti },
    data: {
      tokenHash: createHash('sha256').update(longLivedToken).digest('hex'),
      expiresAt: new Date('2099-01-01T00:00:00Z'),
    },
  });
  return longLivedToken;
}

module.exports = { extendTestJwt };

