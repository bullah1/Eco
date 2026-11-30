// Upload a photo for the website from the POS. Phone photos are shrunk in the browser first so
// pages stay fast, then saved in the public "site-images" bucket (only an admin can write there).

import { supabase } from "@/integrations/supabase/client";

const MAX_SIDE = 1920;
const MAX_BYTES = 5 * 1024 * 1024;

/** Longest side capped at `max`, keeping the shape of the photo. */
export function fitSize(w: number, h: number, max = MAX_SIDE) {
  if (w <= max && h <= max) return { w, h };
  const k = max / Math.max(w, h);
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const { w, h } = fitSize(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.84));
  return blob && blob.size < file.size ? blob : file;
}

/** Saves the photo and returns its public https address. Throws a message a person can read. */
export async function uploadSiteImage(file: File, folder: string): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type))
    throw new Error("Choose a JPG, PNG or WebP photo");
  const body = await shrink(file);
  if (body.size > MAX_BYTES) throw new Error("This photo is too large. Try a smaller one");
  const ext = body.type === "image/png" ? "png" : body.type === "image/webp" ? "webp" : "jpg";
  const safe = folder.replace(/[^a-z0-9-]/gi, "").toLowerCase() || "misc";
  const path = `${safe}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage
    .from("site-images")
    .upload(path, body, { contentType: body.type || "image/jpeg", cacheControl: "31536000" });
  if (error) throw new Error("Couldn't upload the photo. Check you are signed in as admin");
  return supabase.storage.from("site-images").getPublicUrl(path).data.publicUrl;
}
