import nodemailer, { type Transporter } from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  /** console: printed to the server log (development). smtp: really delivered. memory: tests. */
  readonly kind: 'console' | 'smtp' | 'memory';
  send(message: MailMessage): Promise<void>;
}

export class ConsoleMailer implements Mailer {
  readonly kind = 'console';
  /** Recent messages, kept in memory for the development test inbox. Lost on restart. */
  private readonly recent: Array<MailMessage & { sentAt: Date }> = [];
  constructor(private readonly write: (line: string) => void = (line) => console.log(line)) {}
  async send(message: MailMessage): Promise<void> {
    // Development only: the server refuses to start in production with this mailer.
    this.write(`\n[console mail] To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`);
    this.recent.push({ ...message, sentAt: new Date() });
    if (this.recent.length > 500) this.recent.splice(0, this.recent.length - 500);
  }
  /** Newest first, up to 20, for one address (compared without case). */
  inbox(to: string): Array<MailMessage & { sentAt: Date }> {
    const address = to.toLowerCase();
    return this.recent.filter((m) => m.to.toLowerCase() === address).reverse().slice(0, 20);
  }
}

export class MemoryMailer implements Mailer {
  readonly kind = 'memory';
  readonly sent: MailMessage[] = [];
  async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
  }
  /** Most recent message to an address, or undefined. */
  lastTo(to: string): MailMessage | undefined {
    for (let i = this.sent.length - 1; i >= 0; i--) {
      if (this.sent[i]!.to === to) return this.sent[i];
    }
    return undefined;
  }
}

export class SmtpMailer implements Mailer {
  readonly kind = 'smtp';
  private readonly transport: Transporter;
  constructor(
    smtpUrl: string,
    private readonly from: string,
  ) {
    this.transport = nodemailer.createTransport(smtpUrl);
  }
  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail({ from: this.from, to: message.to, subject: message.subject, text: message.text });
  }
}

const SIGN_OFF = '\n\nUNDO — Meet Differently\nThis is an automated message about your account.';

export const emails = {
  verifyEmail: (code: string) => ({
    subject: `Your UNDO verification code: ${code}`,
    text: `Your verification code is ${code}.\n\nIt expires in 10 minutes. If you did not create an UNDO account, you can ignore this email.${SIGN_OFF}`,
  }),
  resetPassword: (code: string) => ({
    subject: `Your UNDO password reset code: ${code}`,
    text: `Use ${code} to reset your password. It expires in 10 minutes.\n\nIf you did not ask to reset your password, you can ignore this email; your password has not changed.${SIGN_OFF}`,
  }),
  passwordChanged: () => ({
    subject: 'Your UNDO password was changed',
    text: `Your password was just changed and every device was signed out.\n\nIf this was not you, reset your password straight away from the sign-in screen.${SIGN_OFF}`,
  }),
  warning: (reason: string) => ({
    subject: 'A warning about your UNDO account',
    text: `We reviewed a report about your account and found it broke our Community Guidelines.\n\nReason: ${reason}\n\nFurther breaches may lead to suspension or a permanent ban.${SIGN_OFF}`,
  }),
  suspended: (reason: string, until: Date) => ({
    subject: 'Your UNDO account has been suspended',
    text: `Your account is suspended until ${formatUtc(until)}.\n\nReason: ${reason}\n\nWhile suspended, your profile is hidden and you cannot message anyone. You can still sign in to download or delete your data.${SIGN_OFF}`,
  }),
  banned: (reason: string) => ({
    subject: 'Your UNDO account has been closed',
    text: `Your account has been permanently closed for breaking our Community Guidelines.\n\nReason: ${reason}\n\nIf you believe this is a mistake, reply to this email to appeal.${SIGN_OFF}`,
  }),
  reportReceived: () => ({
    subject: 'We received your report',
    text: `Thank you for telling us. A member of our safety team will review your report. We will let you know when it has been reviewed.\n\nIf you are in immediate danger, call 999 (UK) or your local emergency number.${SIGN_OFF}`,
  }),
  reportReviewed: (actioned: boolean) => ({
    subject: 'We reviewed your report',
    text: actioned
      ? `We reviewed your report and took action under our Community Guidelines. For privacy we cannot share the details.${SIGN_OFF}`
      : `We reviewed your report and did not find a breach of our Community Guidelines. You can still block anyone at any time.${SIGN_OFF}`,
  }),
  urgentReport: (reportId: string, category: string) => ({
    subject: `[UNDO safety] Priority 1 report: ${category}`,
    text: `A priority 1 report (${category}) was filed and needs review now.\n\nReport ID: ${reportId}`,
  }),
};

/** "7 December 2026 at 22:34 UTC": unambiguous for people in any country. */
export function formatUtc(date: Date): string {
  return `${date.toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' })} UTC`;
}
