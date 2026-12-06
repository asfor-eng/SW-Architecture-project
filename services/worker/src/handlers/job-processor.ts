import { Job, Queue } from "bullmq";
import { CoreRepository } from "../repositories/core.repository";
import { RescueRepository } from "../repositories/rescue.repository";
import { EmailDeliveryAdapter } from "../adapters/email-delivery.adapter";
import { MinioAdapter } from "../adapters/minio.adapter";

interface ThumbnailResizeData {
  photoId: string;
  animalId: string;
  originalKey: string;
}

interface EmailSendData {
  recipientUserId: string;
  applicationId?: string;
  status?: "APPROVED" | "REJECTED";
  reportId?: string;
  matchedReportId?: string;
  foundDescription?: string;
  matchedDescription?: string;
  lat?: number;
  lng?: number;
}

interface ProximityMatchData {
  reportId: string;
  kind: "FOUND";
  lat: number;
  lng: number;
  radiusKm?: number;
}

interface ShelterSosNotificationData {
  reportId: string;
  lat: number;
  lng: number;
  description: string;
}

export interface JobProcessorDependencies {
  core: CoreRepository;
  rescue: RescueRepository;
  storage: MinioAdapter;
  email: EmailDeliveryAdapter;
  queue: Queue;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

export function createJobProcessor(deps: JobProcessorDependencies) {
  async function thumbnailResize(data: unknown): Promise<void> {
    if (
      !isRecord(data) ||
      !isUuid(data.photoId) ||
      !isUuid(data.animalId) ||
      typeof data.originalKey !== "string"
    ) {
      throw new Error("thumbnail.resize job payload is invalid");
    }
    const thumbnailKey = `thumbs/${data.photoId}.webp`;
    await deps.storage.resizeOriginalToWebp(data.originalKey, thumbnailKey);
    await deps.core.setThumbnailKey(data.photoId, data.animalId, thumbnailKey);
  }

  async function emailSend(data: unknown): Promise<void> {
    if (!isRecord(data) || !isUuid(data.recipientUserId)) {
      throw new Error("email.send job payload is invalid");
    }
    const recipient = await deps.core.getUserEmail(data.recipientUserId);
    if (!recipient) {
      throw new Error(`Email recipient ${data.recipientUserId} was not found`);
    }
    const email = data as unknown as EmailSendData;
    if (email.applicationId && email.status) {
      await deps.email.send({
        to: recipient,
        subject: `Adoption application ${email.status.toLowerCase()}`,
        text: `Your adoption application (${email.applicationId}) was ${email.status.toLowerCase()}.`
      });
      return;
    }
    if (email.reportId && email.matchedReportId) {
      await deps.email.send({
        to: recipient,
        subject: "A possible lost and found pet match",
        text: `A FOUND report (${email.reportId}) may match your LOST report (${email.matchedReportId}). ${email.foundDescription ?? ""} ${email.matchedDescription ?? ""}`.trim()
      });
      return;
    }
    throw new Error("email.send job payload is not a supported notification");
  }

  async function proximityMatch(data: unknown): Promise<void> {
    if (
      !isRecord(data) ||
      !isUuid(data.reportId) ||
      data.kind !== "FOUND" ||
      typeof data.lat !== "number" ||
      typeof data.lng !== "number" ||
      !Number.isFinite(data.lat) ||
      !Number.isFinite(data.lng) ||
      data.lat < -90 ||
      data.lat > 90 ||
      data.lng < -180 ||
      data.lng > 180
    ) {
      throw new Error("proximity.match job payload is invalid");
    }
    const matches = await deps.rescue.findActiveLostReportsWithinFiveKm(
      data.lat,
      data.lng
    );
    for (const match of matches) {
      await deps.queue.add(
        "email.send",
        {
          recipientUserId: match.owner_id,
          reportId: data.reportId,
          matchedReportId: match.id,
          foundDescription: typeof data.description === "string" ? data.description : "",
          matchedDescription: match.description,
          lat: data.lat,
          lng: data.lng
        },
        {
          attempts: 5,
          backoff: { type: "exponential", delay: 1000 },
          removeOnComplete: 1000
        }
      );
    }
  }

  async function shelterSosNotification(data: unknown): Promise<void> {
    if (
      !isRecord(data) ||
      !isUuid(data.reportId) ||
      typeof data.lat !== "number" ||
      typeof data.lng !== "number" ||
      !Number.isFinite(data.lat) ||
      !Number.isFinite(data.lng) ||
      data.lat < -90 ||
      data.lat > 90 ||
      data.lng < -180 ||
      data.lng > 180 ||
      typeof data.description !== "string"
    ) {
      throw new Error("shelter.sos-notification job payload is invalid");
    }

    const notification = data as unknown as ShelterSosNotificationData;
    const recipients = await deps.core.getShelterEmails();
    for (const recipient of recipients) {
      await deps.email.send({
        to: recipient,
        subject: "Emergency animal rescue request",
        text: `SOS report ${notification.reportId} needs attention at ${notification.lat}, ${notification.lng}. ${notification.description}`
      });
    }
  }

  return async function process(job: Job): Promise<void> {
    switch (job.name) {
      case "thumbnail.resize":
        await thumbnailResize(job.data);
        return;
      case "email.send":
        await emailSend(job.data);
        return;
      case "proximity.match":
        await proximityMatch(job.data);
        return;
      case "shelter.sos-notification":
        await shelterSosNotification(job.data);
        return;
      default:
        throw new Error(`Unsupported background job: ${job.name}`);
    }
  };
}
