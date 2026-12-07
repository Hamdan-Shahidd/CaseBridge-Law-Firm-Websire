/** Any S3-compatible store; Backblaze B2 in production. */
import { attachment, type Storage } from './types.js';

export interface S3Settings {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export function createS3Storage(settings: S3Settings): Storage {
  // The library is large, so it is loaded when first needed rather than by every start and test.
  async function load() {
    const [s3, presigner] = await Promise.all([
      import('@aws-sdk/client-s3'),
      import('@aws-sdk/s3-request-presigner'),
    ]);
    const client = new s3.S3Client({
      endpoint: settings.endpoint,
      region: settings.region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: settings.accessKeyId,
        secretAccessKey: settings.secretAccessKey,
      },
      // Newer AWS defaults add checksum headers that some S3-compatible stores refuse.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
    return { s3, presigner, client };
  }
  let loaded: ReturnType<typeof load> | undefined;
  const ready = () => (loaded ??= load());
  const Bucket = settings.bucket;

  return {
    async put(Key, Body, ContentType) {
      const { s3, client } = await ready();
      await client.send(new s3.PutObjectCommand({ Bucket, Key, Body, ContentType }));
    },

    async signedDownload(Key, { fileName, contentType, ttlSeconds }) {
      const { s3, presigner, client } = await ready();
      const command = new s3.GetObjectCommand({
        Bucket,
        Key,
        ResponseContentDisposition: attachment(fileName),
        ResponseContentType: contentType,
        ResponseCacheControl: 'no-store',
      });
      return presigner.getSignedUrl(client, command, { expiresIn: ttlSeconds });
    },

    async remove(Key) {
      const { s3, client } = await ready();
      await client.send(new s3.DeleteObjectCommand({ Bucket, Key }));
    },
  };
}
