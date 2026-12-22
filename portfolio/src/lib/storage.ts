import "server-only";
import { del, put } from "@vercel/blob";
import { imageSize } from "image-size";

export type StoredFile = {
  url: string;
  storageKey: string;
  mimeType: string | null;
  size: number;
  width: number | null;
  height: number | null;
};

// Uploads a file to Vercel Blob (public) and returns what the Media model stores.
// Uses BLOB_READ_WRITE_TOKEN from the environment.
export async function uploadFile(
  buffer: Buffer,
  name: string,
  mimeType: string | null,
  folder = "media",
): Promise<StoredFile> {
  const safeName = name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
  const blob = await put(`${folder}/${safeName}`, buffer, {
    access: "public",
    addRandomSuffix: true, // never overwrite, URLs are unguessable
    contentType: mimeType ?? undefined,
  });

  let width: number | null = null;
  let height: number | null = null;
  if (mimeType?.startsWith("image/")) {
    try {
      ({ width, height } = imageSize(buffer));
    } catch {
      // not a supported image format: keep dimensions empty
    }
  }

  return { url: blob.url, storageKey: blob.pathname, mimeType, size: buffer.length, width, height };
}

// Removes a file from Blob. Never throws: a missing file must not block the DB operation.
export async function deleteFile(url: string | null | undefined): Promise<boolean> {
  if (!url?.includes(".blob.vercel-storage.com")) return true; // not ours
  try {
    await del(url);
  } catch (err) {
    console.error("Blob delete failed:", url, err);
  }
  return true;
}
