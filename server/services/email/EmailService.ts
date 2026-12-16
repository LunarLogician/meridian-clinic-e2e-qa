export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailService {
  readonly transportName: 'mock' | 'smtp';
  sendMail(message: EmailMessage): Promise<void>;
}
