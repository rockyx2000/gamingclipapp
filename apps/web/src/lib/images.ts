// 画像の選択と、プロフィール画像の切り抜き（ブラウザ専用）

/** 受け付ける画像の形式（api も同じ 3 つを受け付ける） */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** プロフィール画像の一辺（px）。いちばん大きく出すところ（96px）を、高精細な画面で見ても足りる大きさ */
const AVATAR_SIZE = 512;

export const MAX_AVATAR_ZOOM = 4;

/** 画像のうち、プロフィール画像にする範囲（正方形） */
export interface AvatarCrop {
  /** 中心の位置。画像の幅・高さに対する割合（0〜1） */
  x: number;
  y: number;
  /** 1 で、画像の短い辺いっぱい */
  zoom: number;
}

interface Size {
  width: number;
  height: number;
}

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

/** 切り抜く正方形の左上と一辺（画像のピクセル）。画像の外にはみ出さないように寄せる */
export function cropSquare({ width, height }: Size, crop: AvatarCrop) {
  const side = Math.min(width, height) / crop.zoom;
  return {
    left: clamp(crop.x * width - side / 2, 0, width - side),
    top: clamp(crop.y * height - side / 2, 0, height - side),
    side,
  };
}

/** 枠の中の画像を (dx, dy) だけ動かす。dx, dy は、枠の一辺に対する割合 */
export function moveCrop(image: Size, crop: AvatarCrop, dx: number, dy: number): AvatarCrop {
  const { left, top, side } = cropSquare(image, crop);
  const center = (start: number, delta: number, length: number) =>
    (clamp(start - delta * side, 0, length - side) + side / 2) / length;
  return { ...crop, x: center(left, dx, image.width), y: center(top, dy, image.height) };
}

export const imageSize = (image: HTMLImageElement): Size => ({
  width: image.naturalWidth,
  height: image.naturalHeight,
});

/** 画像ファイルを読み込む。返した画像の src（blob: の URL）は、使い終わったら解放する */
export async function loadImage(file: File): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(image.src);
    throw new Error("画像を読み込めませんでした。別の画像を選んでください");
  }
  return image;
}

/**
 * 範囲を切り抜いて、送る画像を作る。描き直すので、撮影した場所などの付加情報（EXIF）は残らない。
 * WebP で書き出せないブラウザ（Safari）では PNG になる。
 */
export async function renderAvatar(image: HTMLImageElement, crop: AvatarCrop): Promise<Blob> {
  const { left, top, side } = cropSquare(imageSize(image), crop);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = clamp(Math.round(side), 1, AVATAR_SIZE);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("このブラウザでは画像を切り抜けません");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, left, top, side, side, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
  if (!blob) throw new Error("画像を切り抜けませんでした");
  return blob;
}
