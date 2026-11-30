// POST /api/login : body { credential } from the "Sign in with Google" button.
import { OAuth2Client } from 'google-auth-library';
import { handle, send, body, HttpError } from './_lib/http.js';
import { allowed, setSession } from './_lib/auth.js';

export default handle(['POST'], async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new HttpError(500, 'GOOGLE_CLIENT_ID is not set in Vercel. Add it, then redeploy.');
  const { credential } = body(req);
  if (!credential || typeof credential !== 'string') throw new HttpError(400, 'No Google sign-in was received.');
  let info;
  try {
    const ticket = await new OAuth2Client(clientId).verifyIdToken({ idToken: credential, audience: clientId });
    info = ticket.getPayload();
  } catch {
    throw new HttpError(401, 'Google could not confirm that sign-in. Please try again.');
  }
  const email = String((info && info.email) || '').toLowerCase();
  if (!email || !info.email_verified) throw new HttpError(403, 'That Google account has no verified email address.');
  if (!allowed().length) throw new HttpError(500, 'ALLOWED_EMAILS is empty in Vercel. Add the Google emails that may use the planner, then redeploy.');
  if (!allowed().includes(email)) throw new HttpError(403, email + ' is not on the access list for this planner.');
  const user = { email, name: info.name || email, picture: info.picture || '' };
  setSession(res, user);
  send(res, 200, { user });
});
