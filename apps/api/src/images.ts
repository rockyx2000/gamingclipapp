// 画像の差し替え（クリップのサムネイルと、プロフィール画像）

import { HttpError } from "./errors";
import { imageExtension } from "./file-type";
import { getStorage } from "./storage";

interface ReplaceImageOptions {
  /** フォームで届いた値 */
  file: unknown;
  /** エラーの文に使う名前 */
  label: string;
  maxBytes: number;
  /** 保存先のキーの、乱数より前の部分（"<clipId>/thumb-" など） */
  keyPrefix: string;
  /** DB の URL を新しいものに替えて、前の URL を返す */
  swapUrl: (url: string) => Promise<string>;
}

/**
 * 画像を検証して保存し、URL を差し替える。配信は長期キャッシュ（immutable）なので、
 * ファイル名を毎回新しくして URL を変える。前の画像は、保存先にあるものなら消す。
 */
export async function replaceImage({ file, label, maxBytes, keyPrefix, swapUrl }: ReplaceImageOptions): Promise<void> {
  if (!(file instanceof File) || file.size === 0) throw new HttpError(`${label}を選択してください`, 400);
  const ext = await imageExtension(file);
  if (!ext) throw new HttpError(`${label}は JPEG / PNG / WebP の画像を選んでください`, 400);
  if (file.size > maxBytes) {
    throw new HttpError(`${label}は${Math.floor(maxBytes / 1024 / 1024)}MB以下にしてください`, 413);
  }

  const storage = getStorage();
  const key = `${keyPrefix}${crypto.randomUUID().slice(0, 8)}${ext}`;
  await storage.put(key, file.stream());
  let previous: string;
  try {
    previous = await swapUrl(storage.publicUrl(key));
  } catch (err) {
    await storage.deletePrefix(key).catch(() => {});
    throw err;
  }

  // 外部の画像の URL（シードのもの）は触らない
  const prefix = storage.publicUrl("");
  if (previous.startsWith(prefix)) {
    await storage.deletePrefix(previous.slice(prefix.length)).catch(() => {});
  }
}
