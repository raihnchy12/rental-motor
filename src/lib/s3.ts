import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// Cek apakah env S3 sudah diisi
const isS3Configured = Boolean(process.env.S3_BUCKET && process.env.S3_ACCESS_KEY);

export const s3Client = isS3Configured
  ? new S3Client({
      region: process.env.S3_REGION || "us-east-1",
      endpoint: process.env.S3_ENDPOINT || undefined,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY!,
        secretAccessKey: process.env.S3_SECRET_KEY!,
      },
      forcePathStyle: true, // Wajib untuk Wasabi / MinIO
    })
  : null;

/**
 * Menghasilkan URL sementara untuk mengunggah file ke S3
 */
export async function getPresignedPutUrl(fileKey: string, contentType: string) {
  if (!isS3Configured || !s3Client) {
    // MODE MOCK: Jika S3 belum disetup, kita kembalikan URL palsu
    // File tidak akan benar-benar terunggah, tapi UI bisa lanjut.
    console.warn("⚠️ S3 belum dikonfigurasi. Menggunakan MOCK URL.");
    return `https://mock-s3-bucket.local/upload/${fileKey}`;
  }

  const command = new PutObjectCommand({
    Bucket: process.env.S3_BUCKET,
    Key: fileKey,
    ContentType: contentType,
  });

  // URL berlaku selama 60 detik
  return await getSignedUrl(s3Client, command, { expiresIn: 60 });
}
