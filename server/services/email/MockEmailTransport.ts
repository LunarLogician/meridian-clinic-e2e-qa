import {env} from '../../config/env.ts';
import {EmailMessage, EmailService} from './EmailService.ts';

export interface RecordedMockEmail extends EmailMessage {
  sentAt: Date;
}

export class MockEmailTransport implements EmailService {
  public readonly transportName = 'mock' as const;
  private readonly sentMessages: RecordedMockEmail[] = [];
  private shouldFailWith: Error | null = null;

  public async sendMail(message: EmailMessage): Promise<void> {
    if (this.shouldFailWith) {
      throw this.shouldFailWith;
    }

    this.sentMessages.push({
      ...message,
      sentAt: new Date(),
    });

    if (!env.isTest) {
      console.log(`[mock-email] To: ${message.to} | Subject: ${message.subject}`);
    }
  }

  public getSentMessages(): RecordedMockEmail[] {
    return [...this.sentMessages];
  }

  public clearSentMessages(): void {
    this.sentMessages.length = 0;
  }

  public setFailureError(error: Error | null): void {
    this.shouldFailWith = error;
  }
}
