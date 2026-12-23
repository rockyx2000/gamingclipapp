// アップロードのテストで使うファイル。形式の判定に要る先頭のバイト列だけを本物にしてある。

import "./env";
import { readdir } from "node:fs/promises";
import { UPLOAD_DIR } from "../src/config";

const file = (head: string, size: number, name: string, type: string) => {
  const bytes = Buffer.alloc(Math.max(size, head.length));
  bytes.write(head, "latin1");
  return new File([bytes], name, { type });
};

export const mp4 = (size = 1000) => file("\0\0\0\x18ftypmp42", size, "clip.mp4", "video/mp4");
export const jpeg = (size = 100) => file("\xff\xd8\xff\xe0", size, "photo.jpg", "image/jpeg");
export const png = (size = 100) => file("\x89PNG\r\n\x1a\n", size, "photo.png", "image/png");
/** 中身は HTML なのに、指定した形式だと名乗るファイル */
export const disguisedHtml = (type: string) => file("<!doctype html><script>", 100, "fake", type);

export function formData(fields: Record<string, string | File>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
}

/** 保存先にあるファイルの一覧（保存先からの相対パス） */
export async function storedFiles(): Promise<string[]> {
  const entries = await readdir(UPLOAD_DIR, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries
    .filter((e) => e.isFile())
    .map((e) => `${e.parentPath}/${e.name}`.slice(UPLOAD_DIR.length + 1).replaceAll("\\", "/"))
    .sort();
}
