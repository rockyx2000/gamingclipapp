"use client";

// 自分の表示名・自己紹介の編集ダイアログ

import { useState, type FormEvent } from "react";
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
import { PROFILE_LIMITS, type UserProfile } from "@/lib/types";
import { useAuth } from "./AuthProvider";

interface Props {
  profile: UserProfile;
  onClose: () => void;
}

export function ProfileFormDialog({ profile, onClose }: Props) {
  const router = useRouter();
  const { refresh } = useAuth();
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/me/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, bio }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "保存に失敗しました");
      // ヘッダーの名前（AuthProvider）と、ページの両方を新しくする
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
      <form onSubmit={handleSubmit}>
        <DialogTitle>プロフィールを編集</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {error && <Alert severity="error">{error}</Alert>}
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
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose} disabled={submitting}>
            キャンセル
          </Button>
          <Button type="submit" variant="contained" disabled={submitting || !displayName.trim()}>
            {submitting ? "保存中…" : "保存"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
