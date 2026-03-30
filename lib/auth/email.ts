import { Resend } from "resend";

// Lazily initialized to avoid throwing at module load time when the key is absent
// (e.g., during `next build` in CI without real secrets).
let _resend: Resend | null = null;
function getResend(): Resend {
  if (!_resend) {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      throw new Error("RESEND_API_KEY environment variable is not set");
    }
    _resend = new Resend(apiKey);
  }
  return _resend;
}

interface SendMagicLinkEmailParams { to: string; url: string; from: string; }

export async function sendMagicLinkEmail({ to, url, from }: SendMagicLinkEmailParams): Promise<void> {
  if (process.env.NODE_ENV === "development") {
    console.log("\n\n========== MAGIC LINK ==========");
    console.log(`To: ${to}`);
    console.log(`URL: ${url}`);
    console.log("================================\n\n");
    // In dev, skip actual email sending — use the URL above instead
    return;
  }

  const { error } = await getResend().emails.send({
    from,
    to,
    subject: "O seu link de acesso ao CondoGest / Your CondoGest sign-in link",
    html: buildHtml(url),
    text: buildText(url),
  });
  if (error) {
    console.error("[Auth] Failed to send magic link email:", error);
    throw new Error(`Failed to send magic link email: ${error.message}`);
  }
}

function buildHtml(url: string): string {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html><html lang="pt"><body style="font-family:Arial,sans-serif;background:#f4f4f5;margin:0;padding:32px 0;"><table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:8px;overflow:hidden;"><tr><td style="background:#18181b;padding:24px 32px;"><h1 style="margin:0;color:#fff;font-size:22px;font-weight:700;">CondoGest</h1></td></tr><tr><td style="padding:32px;"><h2 style="color:#18181b;margin:0 0 12px;">O seu link de acesso / Your sign-in link</h2><p style="color:#52525b;line-height:1.6;margin:0 0 24px;">PT: Clique no bot&#227;o abaixo para iniciar sess&#227;o. V&#225;lido por <strong>24 horas</strong>.<br>EN: Click the button to sign in. Valid for <strong>24 hours</strong>.</p><table cellpadding="0" cellspacing="0"><tr><td style="border-radius:6px;background:#18181b;"><a href="${url}" style="display:inline-block;padding:12px 24px;color:#fff;text-decoration:none;font-weight:600;font-size:15px;">Iniciar Sess&#227;o / Sign In</a></td></tr></table><p style="color:#71717a;font-size:12px;margin-top:16px;">PT: Se n&#227;o pediu este e-mail, ignore-o.<br>EN: If you did not request this, ignore it.</p></td></tr><tr><td style="background:#f4f4f5;padding:16px;text-align:center;"><p style="margin:0;color:#71717a;font-size:12px;">&copy; ${year} CondoGest</p></td></tr></table></td></tr></table></body></html>`;
}

function buildText(url: string): string {
  const year = new Date().getFullYear();
  return `CondoGest Sign-in Link\n\nPT: Clique no link abaixo para iniciar sessao (valido 24h).\nEN: Click the link below to sign in (valid 24h).\n\n${url}\n\n(c) ${year} CondoGest`;
}
