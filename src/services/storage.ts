import { supabase } from "@/lib/supabase";

export type StorageBucket =
  | "student-photos"
  | "staff-photos"
  | "student-documents"
  | "staff-documents"
  | "school-logos"
  | "generated-invoices"
  | "generated-receipts";

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ALLOWED_DOC_TYPES = [
  ...ALLOWED_IMAGE_TYPES,
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

export async function uploadPrivateFile(
  bucket: StorageBucket,
  schoolId: string,
  file: File,
  folder = "general"
): Promise<string> {
  const isImageBucket =
    bucket === "student-photos" || bucket === "staff-photos" || bucket === "school-logos";
  const maxBytes = bucket === "school-logos" ? 2 * 1024 * 1024 : isImageBucket ? 5 * 1024 * 1024 : 10 * 1024 * 1024;
  const allowed = isImageBucket ? ALLOWED_IMAGE_TYPES : ALLOWED_DOC_TYPES;

  if (file.size > maxBytes) {
    throw new Error(`File exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024)} MB).`);
  }
  if (!allowed.includes(file.type)) {
    throw new Error(`Unsupported file type: ${file.type || "unknown"}`);
  }

  const ext = file.name.split(".").pop() || "bin";
  const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const path = `${schoolId}/${folder}/${safeName}`;

  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    upsert: false,
    contentType: file.type,
  });

  if (error) throw error;
  return path;
}

export async function getSignedFileUrl(
  bucket: StorageBucket,
  path: string | null | undefined,
  expiresInSeconds = 300
): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresInSeconds);
  if (error) return null;
  return data.signedUrl;
}
