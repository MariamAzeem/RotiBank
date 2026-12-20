const AppError = require('../utils/AppError');

let client;

// Verifies the ID token ("credential") the browser got from Google Identity Services and returns
// the verified profile. The controller calls this through the module object so tests can replace it.
async function verifyGoogleToken(credential) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new AppError('Google sign-in is not configured on this server', 501);

  const { OAuth2Client } = require('google-auth-library'); // loaded lazily: the app starts without it
  client = client || new OAuth2Client(clientId);

  let ticket;
  try {
    ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
  } catch (err) {
    throw new AppError('Invalid Google sign-in token', 401);
  }
  const p = ticket.getPayload();
  return {
    sub: p.sub,
    email: p.email,
    emailVerified: !!p.email_verified,
    name: p.name || p.email,
    picture: p.picture,
  };
}

module.exports = { verifyGoogleToken };
