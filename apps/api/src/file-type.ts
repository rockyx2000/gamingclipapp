// アップロードされたファイルの形式の判定。ブラウザの申告（Content-Type）は自由に偽れるので、
// 先頭のバイト列で確かめる。HTML などを動画や画像と偽って保存・配信させないため。

import { VIDEO_EXTENSIONS } from "./config";

/** 判定に必要な先頭のバイト数 */
const HEAD_BYTES = 12;

/** 先頭のバイト列を、1 バイト 1 文字の文字列にする（シグネチャを文字で比べられるように） */
async function readHead(file: File): Promise<string> {
  return Buffer.from(await file.slice(0, HEAD_BYTES).arrayBuffer()).toString("latin1");
}

// MP4 と MOV は、先頭のボックスの種類が 5〜8 バイト目に入る。古い MOV には ftyp が無いものがある
const VIDEO_SIGNATURES: Record<string, RegExp> = {
  "video/mp4": /^[^]{4}ftyp/,
  "video/quicktime": /^[^]{4}(ftyp|moov|mdat|wide|free|skip|pnot)/,
  "video/webm": /^\x1a\x45\xdf\xa3/,
};

/** 動画の保存時の拡張子。対応していない形式か、中身が申告と違えば undefined */
export async function videoExtension(file: File): Promise<string | undefined> {
  if (!Object.hasOwn(VIDEO_EXTENSIONS, file.type)) return undefined;
  return VIDEO_SIGNATURES[file.type].test(await readHead(file)) ? VIDEO_EXTENSIONS[file.type] : undefined;
}

const IMAGE_SIGNATURES: [RegExp, string][] = [
  [/^\xff\xd8\xff/, ".jpg"],
  [/^\x89PNG\r\n\x1a\n/, ".png"],
  [/^RIFF[^]{4}WEBP/, ".webp"],
];

/**
 * サムネイル画像の保存時の拡張子。対応していない形式なら undefined。
 * 拡張子だけ .jpg に変えた WebP のような画像も珍しくないので、申告は見ずに中身で決める。
 */
export async function imageExtension(file: File): Promise<string | undefined> {
  const head = await readHead(file);
  return IMAGE_SIGNATURES.find(([signature]) => signature.test(head))?.[1];
}
