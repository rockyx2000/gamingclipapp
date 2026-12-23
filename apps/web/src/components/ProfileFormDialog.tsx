"use client";

// 自分のプロフィール（画像・表示名・自己紹介）の編集ダイアログ

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { apiErrorMessage } from "@/lib/error-message";
import { renderAvatar } from "@/lib/images";
import { PROFILE_LIMITS, type UserProfile } from "@/lib/types";
import { useAuth } from "./AuthProvider";
import { AvatarField, type AvatarDraft } from "./AvatarField";

interface Props {
  profile: UserProfile;
  onClose: () => void;
}

/** api に送る。断られたら、画面に出せる文言の Error を投げる */
async function send(url: string, init: RequestInit): Promise<void> {
  const res = await fetch(url, init);
  if (res.ok) return;
  const data = await res.json();
  throw new Error(data.error ?? "保存に失敗しました");
}

export function ProfileFormDialog({ profile, onClose }: Props) {
  const router = useRouter();
  const { refresh } = useAuth();
  const formId = useId();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [avatar, setAvatar] = useState<AvatarDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      // 断られやすい画像を先に送る（断られたら、名前だけが変わった状態にしない）
      if (avatar) {
        const form = new FormData();
        form.set("avatar", await renderAvatar(avatar.image, avatar.crop), "avatar");
        await send("/api/me/avatar", { method: "PUT", body: form });
      }
      await send("/api/me/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, bio }),
      });
      // ヘッダーの画像と名前（AuthProvider）と、ページの両方を新しくする
      await refresh();
      router.refresh();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onClose={() => !submitting && onClose()} fullWidth maxWidth="sm">
      <DialogTitle>プロフィールを編集</DialogTitle>
      {/* 背の低い画面でも「保存」が見えるように、スクロールするのは中身だけにする */}
      <DialogContent>
        <Stack component="form" id={formId} onSubmit={handleSubmit} spacing={2} sx={{ pt: 1 }}>
          <AvatarField
            currentUrl={profile.avatarUrl}
            value={avatar}
            onChange={setAvatar}
            disabled={submitting}
          />
          <TextField
            label="表示名"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
            autoFocus
            slotProps={{ htmlInput: { maxLength: PROFILE_LIMITS.displayName } }}
            helperText={`@${profile.username} は変えられません`}
          />
          <TextField
            label="自己紹介"
            placeholder="よく遊ぶゲーム、ランク、活動時間帯など"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            multiline
            minRows={3}
            slotProps={{ htmlInput: { maxLength: PROFILE_LIMITS.bio } }}
            helperText={`${bio.length} / ${PROFILE_LIMITS.bio}`}
          />
        </Stack>
      </DialogContent>
      {error && (
        <Alert severity="error" sx={{ mx: 3, mt: 1 }}>
          {error}
        </Alert>
      )}
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={submitting}>
          キャンセル
        </Button>
        <Button
          type="submit"
          form={formId}
          variant="contained"
          disabled={submitting || !displayName.trim()}
        >
          {submitting ? "保存中…" : "保存"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
