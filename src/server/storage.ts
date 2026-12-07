import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Archivos originales del material de estudio.
 * - Publicada: almacenamiento privado de Supabase (cubo «materiales», solo accesible desde el servidor).
 * - En local y en las pruebas: carpeta del disco (.data/materiales).
 */
const BUCKET = "materiales";
const supa = () => (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY } : null);
const localDir = () => process.env.UPLOAD_DIR ?? path.join(process.cwd(), ".data", "materiales");

let bucketReady = false;
async function storageClient() {
  const cfg = supa()!;
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false } });
  if (!bucketReady) {
    const { error } = await client.storage.createBucket(BUCKET, { public: false, fileSizeLimit: 10 * 1024 * 1024 });
    if (error && !/already exists|duplicate/i.test(error.message)) console.error("Almacenamiento:", error.message);
    bucketReady = true;
  }
  return client.storage.from(BUCKET);
}

const safe = (key: string) => {
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}(\.[a-z0-9]{1,5})?$/.test(key)) throw new Error("Ruta de archivo no válida");
  return key;
};

export async function saveFile(key: string, bytes: Uint8Array, mimeType: string): Promise<void> {
  safe(key);
  if (supa()) {
    const bucket = await storageClient();
    const { error } = await bucket.upload(key, bytes, { contentType: mimeType, upsert: true });
    if (error) throw new Error("No se ha podido guardar el archivo: " + error.message);
    return;
  }
  const file = path.join(localDir(), key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
}

export async function loadFile(key: string): Promise<Uint8Array> {
  safe(key);
  if (supa()) {
    const bucket = await storageClient();
    const { data, error } = await bucket.download(key);
    if (error || !data) throw new Error("No se ha podido leer el archivo" + (error ? ": " + error.message : ""));
    return new Uint8Array(await data.arrayBuffer());
  }
  return new Uint8Array(await readFile(path.join(localDir(), key)));
}

export async function deleteFile(key: string): Promise<void> {
  safe(key);
  if (supa()) {
    const bucket = await storageClient();
    await bucket.remove([key]);
    return;
  }
  await rm(path.join(localDir(), key), { force: true });
}
