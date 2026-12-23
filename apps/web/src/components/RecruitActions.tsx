"use client";

// 募集した人だけに出す操作（締め切る・再開する・編集・削除）

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import { apiErrorMessage } from "@/lib/error-message";
import type { RecruitStatus } from "@/lib/types";

interface Props {
  recruitId: string;
  status: RecruitStatus;
}

export function RecruitActions({ recruitId, status }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (init: RequestInit, failure: string) => {
    const res = await fetch(`/api/recruits/${recruitId}`, init);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.error ?? failure);
    }
  };

  const handleToggleStatus = async () => {
    setBusy(true);
    setError(null);
    try {
      await send(
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: status === "open" ? "closed" : "open" }),
        },
        "変更できませんでした",
      );
      router.refresh();
    } catch (err) {
      setError(apiErrorMessage(err, "変更できませんでした"));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await send({ method: "DELETE" }, "削除できませんでした");
      router.push("/recruits");
      router.refresh();
    } catch (err) {
      setConfirmDelete(false);
      setError(apiErrorMessage(err, "削除できませんでした"));
      setBusy(false);
    }
  };

  return (
    <Box sx={{ mt: 3 }}>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
        <Button variant="outlined" size="small" onClick={() => void handleToggleStatus()} disabled={busy}>
          {status === "open" ? "募集を締め切る" : "募集を再開する"}
        </Button>
        <Button
          component={Link}
          href={`/recruits/${recruitId}/edit`}
          variant="outlined"
          size="small"
          startIcon={<EditOutlinedIcon />}
          disabled={busy}
        >
          編集
        </Button>
        <Button color="error" size="small" onClick={() => setConfirmDelete(true)} disabled={busy}>
          削除
        </Button>
      </Stack>

      <Dialog open={confirmDelete} onClose={() => !busy && setConfirmDelete(false)}>
        <DialogTitle>この募集を削除しますか？</DialogTitle>
        <DialogContent>
          <DialogContentText>
            コメントも一緒に消え、元に戻すことはできません。やり取りを残したいときは、「募集を締め切る」を使ってください。
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDelete(false)} disabled={busy}>
            キャンセル
          </Button>
          <Button color="error" onClick={() => void handleDelete()} disabled={busy}>
            削除する
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
