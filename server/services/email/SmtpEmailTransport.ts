import nodemailer, {Transporter} from 'nodemailer';
import {env} from '../../config/env.ts';
import {EmailMessage, EmailService} from './EmailService.ts';

export class SmtpEmailTransport implements EmailService {
  public readonly transportName = 'smtp' as const;
  private transporter: Transporter;

  constructor() {
    if (!env.smtp.host) {
      throw new Error('SMTP_HOST must be configured when EMAIL_TRANSPORT=smtp');
    }

    this.transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth:
        env.smtp.user && env.smtp.pass
          ? {
              user: env.smtp.user,
              pass: env.smtp.pass,
            }
          : undefined,
    });
  }

  public async sendMail(message: EmailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: env.smtp.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  }
}
