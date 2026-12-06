import { Client } from "minio";

export class StorageAdapter {
  private bucketReady: Promise<void> | null = null;

  constructor(
    private readonly client: Client,
    private readonly bucket: string
  ) {}

  async uploadOriginal(
    key: string,
    content: Buffer,
    contentType: string
  ): Promise<void> {
    await this.ensureBucket();
    await this.client.putObject(
      this.bucket,
      key,
      content,
      content.length,
      { "Content-Type": contentType }
    );
  }

  private async ensureBucket(): Promise<void> {
    if (!this.bucketReady) {
      this.bucketReady = (async () => {
        const exists = await this.client.bucketExists(this.bucket);
        if (!exists) {
          await this.client.makeBucket(this.bucket);
        }
      })();
    }
    try {
      await this.bucketReady;
    } catch (error) {
      this.bucketReady = null;
      throw error;
    }
  }
}
