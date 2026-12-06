import assert from "node:assert/strict";
import { Job } from "bullmq";
import { JobProcessorDependencies, createJobProcessor } from "./job-processor";

async function main(): Promise<void> {
  const resized: Array<[string, string]> = [];
  const thumbnailUpdates: Array<[string, string, string]> = [];
  const delivered: Array<{ to: string; subject: string; text: string }> = [];
  const queued: Array<{ name: string; data: Record<string, unknown> }> = [];
  let proximityQuery: [number, number] | undefined;

  const dependencies = {
    core: {
      async setThumbnailKey(photoId: string, animalId: string, key: string) {
        thumbnailUpdates.push([photoId, animalId, key]);
      },
      async getUserEmail(userId: string) {
        return userId === "10000000-0000-4000-8000-000000000001"
          ? "public@example.test"
          : null;
      },
      async getShelterEmails() {
        return ["shelter@example.test"];
      }
    },
    rescue: {
      async findActiveLostReportsWithinFiveKm(lat: number, lng: number) {
        proximityQuery = [lat, lng];
        return [{
          id: "60000000-0000-4000-8000-000000000001",
          owner_id: "10000000-0000-4000-8000-000000000001",
          description: "Brown dog",
          lat,
          lng
        }];
      }
    },
    storage: {
      async resizeOriginalToWebp(originalKey: string, thumbnailKey: string) {
        resized.push([originalKey, thumbnailKey]);
      }
    },
    email: {
      async send(message: { to: string; subject: string; text: string }) {
        delivered.push(message);
      }
    },
    queue: {
      async add(name: string, data: Record<string, unknown>) {
        queued.push({ name, data });
      }
    }
  } as unknown as JobProcessorDependencies;

  const process = createJobProcessor(dependencies);
  const run = (name: string, data: Record<string, unknown>) =>
    process({ name, data } as Job);

  const photoId = "50000000-0000-4000-8000-000000000001";
  const animalId = "50000000-0000-4000-8000-000000000002";
  await run("thumbnail.resize", {
    photoId,
    animalId,
    originalKey: `originals/${animalId}/photo.jpg`
  });
  assert.deepEqual(resized, [[
    `originals/${animalId}/photo.jpg`,
    `thumbs/${photoId}.webp`
  ]]);
  assert.deepEqual(thumbnailUpdates, [[photoId, animalId, `thumbs/${photoId}.webp`]]);

  await run("email.send", {
    recipientUserId: "10000000-0000-4000-8000-000000000001",
    applicationId: "application-1",
    status: "APPROVED"
  });
  assert.equal(delivered[0]?.to, "public@example.test");
  assert.match(delivered[0]?.text ?? "", /approved/);

  await run("proximity.match", {
    reportId: "60000000-0000-4000-8000-000000000002",
    kind: "FOUND",
    lat: 30.0444,
    lng: 31.2357,
    radiusKm: 5
  });
  assert.deepEqual(proximityQuery, [30.0444, 31.2357]);
  assert.equal(queued[0]?.name, "email.send");
  assert.equal(queued[0]?.data.recipientUserId, "10000000-0000-4000-8000-000000000001");

  await run("shelter.sos-notification", {
    reportId: "60000000-0000-4000-8000-000000000003",
    lat: 30.0444,
    lng: 31.2357,
    description: "Injured animal"
  });
  assert.equal(delivered[1]?.to, "shelter@example.test");
  assert.match(delivered[1]?.text ?? "", /Injured animal/);

  await assert.rejects(
    run("thumbnail.resize", { photoId: "invalid", animalId, originalKey: "bad" }),
    /payload is invalid/
  );
  console.log("job processor tests passed");
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
