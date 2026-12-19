import { v2 as cloudinary } from "cloudinary";

function getCloudinaryCredentials() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? "";
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() ?? "";
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() ?? "";
  return { cloudName, apiKey, apiSecret };
}

export function isCloudinaryConfigured(): boolean {
  const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
  return Boolean(cloudName && apiKey && apiSecret);
}

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
}

/**
 * Uploads a generated featured image buffer to Cloudinary under the
 * ai-and-beyond/ai-tools folder and returns its public HTTPS URL.
 */
export async function uploadFeaturedImage(params: {
  buffer: Buffer;
  slug: string;
}): Promise<CloudinaryUploadResult> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error(
      "Cloudinary credentials are not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET."
    );
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  const publicId = `${params.slug.slice(0, 64)}-${Date.now()}`;

  return new Promise<CloudinaryUploadResult>((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "ai-and-beyond/ai-tools",
        public_id: publicId,
        resource_type: "image",
        format: "jpg",
        transformation: [
          {
            quality: "auto:good",
            width: 1280,
            height: 720,
            crop: "fill",
            gravity: "auto",
          },
        ],
        overwrite: false,
      },
      (error, result) => {
        if (error || !result?.secure_url) {
          reject(
            new Error(
              error?.message || "Cloudinary upload failed without returning a secure URL."
            )
          );
          return;
        }
        resolve({
          secureUrl: result.secure_url,
          publicId: result.public_id,
        });
      }
    );

    uploadStream.end(params.buffer);
  });
}
