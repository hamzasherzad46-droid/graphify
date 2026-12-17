/**
 * The email with a 6-digit code, sent through Resend or Brevo (whichever key is set). Kept apart
 * from the server so it can be checked on its own.
 */

export const CODE_MINUTES = 15;

/** Subject and body. The app owner's email (admin) opens with a welcome of its own. */
export function codeEmail(code, university, admin = false) {
  const lead = admin ? 'Enter it in the app to sign in as admin.' : `Enter it in the app to confirm you study at ${university}.`;
  const subject = admin ? `Welcome admin · your UniCircle code: ${code}` : `Your UniCircle code: ${code}`;
  const text =
    (admin ? 'Welcome admin\n\n' : '') +
    `Your UniCircle code is ${code}\n\n${lead} It works for ${CODE_MINUTES} minutes.\n\nIf you didn't ask for this, you can ignore this email.`;
  const html =
    `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#141B34">` +
    (admin ? `<p style="font-size:24px;font-weight:700;margin:0 0 20px">Welcome admin</p>` : '') +
    `<p style="font-size:15px;margin:0 0 16px">Your UniCircle code is</p>` +
    `<p style="font-size:34px;font-weight:700;letter-spacing:6px;margin:0 0 16px">${code}</p>` +
    `<p style="font-size:15px;line-height:1.5;margin:0 0 16px">${lead} It works for ${CODE_MINUTES} minutes.</p>` +
    `<p style="font-size:13px;color:#6B7089;margin:0">If you didn't ask for this, you can ignore this email.</p></div>`;
  return { subject, text, html };
}

/** Sends the code by email. Returns false if it couldn't be sent. */
export async function sendCode(env, to, code, university, admin = false) {
  const { subject, text, html } = codeEmail(code, university, admin);
  return sendMail(env, [to], subject, text, { html });
}

const escape = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Sends an email through Resend or Brevo. `replyTo` is where answers go (someone who wrote in).
 * Plain text is also sent as simple HTML when no HTML is given. Returns false if it couldn't be sent.
 */
export async function sendMail(env, to, subject, text, { html, replyTo } = {}) {
  if (!to.length) return false;
  const body = html || `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#141B34;white-space:pre-wrap">${escape(text)}</div>`;
  try {
    if (env.RESEND_KEY) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.EMAIL_FROM || 'UniCircle <onboarding@resend.dev>', to, subject, text, html: body, ...(replyTo ? { reply_to: replyTo } : {}) }),
      });
      if (!r.ok) console.error('resend', r.status, (await r.text()).slice(0, 300));
      return r.ok;
    }
    if (env.BREVO_KEY) {
      const headers = { 'api-key': env.BREVO_KEY, 'Content-Type': 'application/json', Accept: 'application/json' };
      let from = env.EMAIL_FROM || '';
      if (!from) {
        // The sender address confirmed when the Brevo account was made.
        const r = await fetch('https://api.brevo.com/v3/senders', { headers });
        const list = r.ok ? (await r.json()).senders || [] : [];
        from = (list.find((x) => x.active) || list[0] || {}).email || '';
      }
      const m = /^(.*?)\s*<([^>]+)>$/.exec(from);
      const sender = m ? { name: m[1] || 'UniCircle', email: m[2] } : { name: 'UniCircle', email: from };
      if (!sender.email) return false;
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers,
        body: JSON.stringify({ sender, to: to.map((email) => ({ email })), subject, textContent: text, htmlContent: body, ...(replyTo ? { replyTo: { email: replyTo } } : {}) }),
      });
      if (!r.ok) console.error('brevo', r.status, (await r.text()).slice(0, 300));
      return r.ok;
    }
  } catch (e) {
    console.error('email', e);
  }
  return false;
}
