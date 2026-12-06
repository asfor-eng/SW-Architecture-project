export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface EmailDeliveryConfig {
  from: string | undefined;
  resendApiKey: string | undefined;
  sendGridApiKey: string | undefined;
}

export class EmailDeliveryAdapter {
  constructor(private readonly config: EmailDeliveryConfig) {}

  async send(message: EmailMessage): Promise<void> {
    const { resendApiKey, sendGridApiKey, from } = this.config;
    if (!resendApiKey && !sendGridApiKey) {
      console.info(
        JSON.stringify({
          event: "email.delivery.local",
          to: message.to,
          subject: message.subject,
          text: message.text,
          timestamp: new Date().toISOString()
        })
      );
      return;
    }
    if (!from) {
      throw new Error("EMAIL_FROM is required when an email provider is configured");
    }

    let response: Response;
    if (resendApiKey) {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text
        }),
        signal: AbortSignal.timeout(10_000)
      });
    } else {
      response = await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${sendGridApiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: message.to }] }],
          from: { email: from },
          subject: message.subject,
          content: [{ type: "text/plain", value: message.text }]
        }),
        signal: AbortSignal.timeout(10_000)
      });
    }
    await response.body?.cancel();
    if (!response.ok) {
      throw new Error(`Email provider rejected the message (${response.status})`);
    }
  }
}
