"use client";

// プロフィール画像の選択（プロフィールの編集の中で使う）。選んだ画像は、ドラッグか矢印キーで動かし、
// つまみで拡大して、丸に収まる範囲を決める。切り抜くのは保存するとき（lib/images.ts の renderAvatar）。

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Slider from "@mui/material/Slider";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import AddAPhotoOutlinedIcon from "@mui/icons-material/AddAPhotoOutlined";
import ZoomInIcon from "@mui/icons-material/ZoomIn";
import ZoomOutIcon from "@mui/icons-material/ZoomOut";
import {
  IMAGE_TYPES,
  MAX_AVATAR_ZOOM,
  cropSquare,
  imageSize,
  loadImage,
  moveCrop,
  type AvatarCrop,
} from "@/lib/images";
import { colors } from "@/theme";

/** 選んだ画像と、その中で使う範囲 */
export interface AvatarDraft {
  image: HTMLImageElement;
  crop: AvatarCrop;
}

/** 矢印キー 1 回で動かす量（枠の一辺に対する割合） */
const KEY_STEP = 0.05;
const KEY_MOVES: Record<string, [dx: number, dy: number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
};

interface Props {
  currentUrl: string;
  /** まだ選んでいなければ null */
  value: AvatarDraft | null;
  onChange: (next: AvatarDraft | null) => void;
  disabled: boolean;
}

export function AvatarField({ currentUrl, value, onChange, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 選び直したときと閉じたときに、プレビュー用の blob URL を解放する
  const image = value?.image;
  useEffect(() => (image ? () => URL.revokeObjectURL(image.src) : undefined), [image]);

  const handlePick = async (file: File) => {
    setError(null);
    if (!IMAGE_TYPES.includes(file.type)) {
      setError("JPEG / PNG / WebP の画像を選んでください");
      return;
    }
    setLoading(true);
    try {
      onChange({ image: await loadImage(file), crop: { x: 0.5, y: 0.5, zoom: 1 } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "画像を読み込めませんでした");
    } finally {
      setLoading(false);
    }
  };

  const picker = (
    <Button
      variant="outlined"
      size="small"
      startIcon={<AddAPhotoOutlinedIcon />}
      onClick={() => inputRef.current?.click()}
      disabled={disabled || loading}
    >
      {value ? "別の画像を選ぶ" : "画像を変更"}
    </Button>
  );

  return (
    <Box>
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_TYPES.join(",")}
        hidden
        aria-label="プロフィール画像のファイル"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // 同じファイルをもう一度選んでも、onChange が届くようにする
          e.target.value = "";
          if (file) void handlePick(file);
        }}
      />
      {value ? (
        <Stack spacing={1} sx={{ alignItems: "center" }}>
          <CropArea value={value} onChange={onChange} disabled={disabled} hintId={hintId} />
          <Stack direction="row" spacing={2} sx={{ width: "100%", maxWidth: 260, alignItems: "center" }}>
            <ZoomOutIcon fontSize="small" sx={{ color: "text.secondary" }} />
            <Slider
              aria-label="拡大"
              size="small"
              min={1}
              max={MAX_AVATAR_ZOOM}
              step={0.05}
              value={value.crop.zoom}
              onChange={(_, zoom) => onChange({ ...value, crop: { ...value.crop, zoom: zoom as number } })}
              disabled={disabled}
            />
            <ZoomInIcon fontSize="small" sx={{ color: "text.secondary" }} />
          </Stack>
          <Typography id={hintId} variant="caption" sx={{ color: "text.secondary", textAlign: "center" }}>
            ドラッグか矢印キーで動かせます
          </Typography>
          <Stack
            direction="row"
            useFlexGap
            spacing={1}
            sx={{ flexWrap: "wrap", justifyContent: "center", "& > button": { whiteSpace: "nowrap" } }}
          >
            {picker}
            <Button size="small" onClick={() => onChange(null)} disabled={disabled}>
              元の画像に戻す
            </Button>
          </Stack>
        </Stack>
      ) : (
        <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
          <Avatar src={currentUrl} alt="" sx={{ width: 72, height: 72 }} />
          {picker}
        </Stack>
      )}
      {error && (
        <Typography variant="caption" color="error" role="alert" component="p" sx={{ mt: 1 }}>
          {error}
        </Typography>
      )}
    </Box>
  );
}

/** 画像を動かして、使う範囲を決める枠。丸の中が、そのままプロフィール画像になる */
function CropArea({
  value: { image, crop },
  onChange,
  disabled,
  hintId,
}: {
  value: AvatarDraft;
  onChange: (next: AvatarDraft) => void;
  disabled: boolean;
  /** 動かし方の説明の id */
  hintId: string;
}) {
  const drag = useRef<{ x: number; y: number; crop: AvatarCrop } | null>(null);
  const size = imageSize(image);
  const { left, top, side } = cropSquare(size, crop);
  const percent = (n: number) => `${(n / side) * 100}%`;

  const handlePointerDown = (e: PointerEvent<HTMLElement>) => {
    if (disabled || !e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, crop };
  };

  const handlePointerMove = (e: PointerEvent<HTMLElement>) => {
    if (!drag.current || !e.isPrimary) return;
    const { x, y, crop: start } = drag.current;
    const width = e.currentTarget.clientWidth;
    onChange({ image, crop: moveCrop(size, start, (e.clientX - x) / width, (e.clientY - y) / width) });
  };

  const endDrag = () => {
    drag.current = null;
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const move = KEY_MOVES[e.key];
    if (disabled || !move) return;
    e.preventDefault();
    onChange({ image, crop: moveCrop(size, crop, ...move) });
  };

  return (
    <Box
      role="group"
      tabIndex={disabled ? -1 : 0}
      aria-label="プロフィール画像にする範囲"
      aria-describedby={hintId}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={handleKeyDown}
      sx={{
        position: "relative",
        width: "100%",
        maxWidth: 260,
        aspectRatio: "1",
        overflow: "hidden",
        borderRadius: 1,
        bgcolor: "#000",
        cursor: "grab",
        "&:active": { cursor: "grabbing" },
        // 指でなぞったときに、画面のスクロールではなく画像の移動にする
        touchAction: "none",
        userSelect: "none",
        "&:focus-visible": { outline: `2px solid ${colors.accent}`, outlineOffset: 2 },
      }}
    >
      <Box
        component="img"
        src={image.src}
        alt=""
        draggable={false}
        sx={{ position: "absolute", maxWidth: "none" }}
        style={{
          width: percent(size.width),
          height: percent(size.height),
          left: percent(-left),
          top: percent(-top),
        }}
      />
      {/* 丸の外側を暗くする */}
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          border: "1px solid rgba(255,255,255,0.7)",
          boxShadow: "0 0 0 999px rgba(0,0,0,0.6)",
          pointerEvents: "none",
        }}
      />
    </Box>
  );
}
