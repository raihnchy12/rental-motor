import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

export { cloudinary };

/**
 * Membuat signature untuk upload langsung dari client (browser)
 * ke Cloudinary tanpa harus lewat server Next.js.
 */
export function generateCloudinarySignature(folder: string) {
  const timestamp = Math.round(new Date().getTime() / 1000);

  // Parameter yang akan di-sign.
  // type: "private" WAJIB agar foto KTP/SIM tidak bisa diakses publik.
  const paramsToSign = {
    timestamp,
    folder,
    type: "private",
  };

  const signature = cloudinary.utils.api_sign_request(
    paramsToSign,
    process.env.CLOUDINARY_API_SECRET!
  );

  return {
    timestamp,
    signature,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    folder,
  };
}
