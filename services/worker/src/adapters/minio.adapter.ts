import { Client } from "minio";
import { PassThrough, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import sharp from "sharp";

export class MinioAdapter {
  constructor(
    private readonly client: Client,
    readonly bucket: string
  ) {}

  async ensureBucket(): Promise<void> {
    if (!(await this.client.bucketExists(this.bucket))) {
      try {
        await this.client.makeBucket(this.bucket);
      } catch (error) {
        if (!(await this.client.bucketExists(this.bucket))) {
          throw error;
        }
      }
    }

    await this.client.setBucketPolicy(
      this.bucket,
      JSON.stringify({
        Version: "2012-10-17",
        Statement: [
          {
            Effect: "Allow",
            Principal: { AWS: ["*"] },
            Action: ["s3:GetObject"],
            Resource: [`arn:aws:s3:::${this.bucket}/thumbs/*`]
          }
        ]
      })
    );
  }

  async resizeOriginalToWebp(
    originalKey: string,
    thumbnailKey: string
  ): Promise<void> {
    if (
      !originalKey.startsWith("originals/") ||
      originalKey.split("/").includes("..") ||
      !thumbnailKey.startsWith("thumbs/") ||
      thumbnailKey.split("/").includes("..")
    ) {
      throw new Error("Image object keys are invalid");
    }
    const original = await this.client.getObject(this.bucket, originalKey);
    const transformed = new PassThrough();
    const upload = this.client.putObject(
      this.bucket,
      thumbnailKey,
      transformed,
      -1,
      { "Content-Type": "image/webp", "Cache-Control": "public, max-age=86400" }
    );
    const conversion = pipeline(
      original as Readable,
      sharp().rotate().resize({ width: 480, withoutEnlargement: true }).webp({
        quality: 80,
        effort: 4
      }),
      transformed
    );
    const results = await Promise.allSettled([conversion, upload]);
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );
    if (failed) {
      throw failed.reason;
    }
  }
}
