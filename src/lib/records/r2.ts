/**
 * Cloudflare R2, through its S3-compatible API.
 * Credentials stay on the server. When they are unset, uploads stay off.
 */
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint: string;
}

type Env = Record<string, string | undefined>;

export function r2ConfigFrom(env: Env): R2Config | null {
  const accountId = env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = env.R2_BUCKET?.trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  const endpoint = env.R2_ENDPOINT?.trim() || `https://${accountId}.r2.cloudflarestorage.com`;
  if (!endpoint.startsWith("https://")) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket, endpoint };
}

export function isR2Configured(env: Env = process.env): boolean {
  return r2ConfigFrom(env) !== null;
}

let cached: { key: string; client: S3Client } | null = null;

function clientFor(config: R2Config): S3Client {
  const key = `${config.endpoint}|${config.accessKeyId}|${config.bucket}`;
  if (cached?.key === key) return cached.client;
  const client = new S3Client({
    region: "auto",
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  cached = { key, client };
  return client;
}

function requireConfig(): R2Config {
  const config = r2ConfigFrom(process.env);
  if (!config) throw new Error("File storage is not set up");
  return config;
}

/** Store a member file from the app server. The browser never talks to R2 directly. */
export async function putRecordObject(input: {
  key: string;
  contentType: string;
  body: Uint8Array;
}): Promise<void> {
  const config = requireConfig();
  await clientFor(config).send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: input.key,
      Body: input.body,
      ContentType: input.contentType,
      ContentLength: input.body.byteLength,
    })
  );
}

/** A short-lived address the browser uses to send the file straight to R2. */
export async function presignRecordPut(input: {
  key: string;
  contentType: string;
  byteSize: number;
}): Promise<string> {
  const config = requireConfig();
  const command = new PutObjectCommand({
    Bucket: config.bucket,
    Key: input.key,
    ContentType: input.contentType,
    ContentLength: input.byteSize,
  });
  return getSignedUrl(clientFor(config), command, { expiresIn: 600 });
}

export async function headRecordObject(key: string): Promise<{ byteSize: number } | null> {
  const config = requireConfig();
  try {
    const head = await clientFor(config).send(
      new HeadObjectCommand({ Bucket: config.bucket, Key: key })
    );
    if (typeof head.ContentLength !== "number") return null;
    return { byteSize: head.ContentLength };
  } catch {
    return null;
  }
}

export async function readRecordPrefix(key: string, length: number): Promise<Uint8Array | null> {
  const config = requireConfig();
  try {
    const object = await clientFor(config).send(
      new GetObjectCommand({
        Bucket: config.bucket,
        Key: key,
        Range: `bytes=0-${Math.max(0, length - 1)}`,
      })
    );
    if (!object.Body) return null;
    return object.Body.transformToByteArray();
  } catch {
    return null;
  }
}

export async function readRecordObject(key: string): Promise<Uint8Array | null> {
  const config = requireConfig();
  try {
    const object = await clientFor(config).send(
      new GetObjectCommand({ Bucket: config.bucket, Key: key })
    );
    if (!object.Body) return null;
    return object.Body.transformToByteArray();
  } catch {
    return null;
  }
}

export async function deleteRecordObject(key: string): Promise<void> {
  const config = requireConfig();
  await clientFor(config).send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
}
