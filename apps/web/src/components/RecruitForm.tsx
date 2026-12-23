"use client";

// メンバー募集のフォーム（新規投稿と編集で共用）。recruit を渡すと、その募集の編集になる。

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { apiErrorMessage } from "@/lib/error-message";
import { RECRUIT_LIMITS, type Game, type RecruitWithGame } from "@/lib/types";
import { gameMenuItems } from "./gameMenuItems";

interface Props {
  games: Game[];
  recruit?: RecruitWithGame;
}

export function RecruitForm({ games, recruit }: Props) {
  const router = useRouter();
  const [gameId, setGameId] = useState(recruit?.gameId ?? "");
  const [title, setTitle] = useState(recruit?.title ?? "");
  const [body, setBody] = useState(recruit?.body ?? "");
  const [positions, setPositions] = useState(recruit?.positions.join(", ") ?? "");
  const [rank, setRank] = useState(recruit?.rank ?? "");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(recruit ? `/api/recruits/${recruit.id}` : "/api/recruits", {
        method: recruit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameId,
          title,
          body,
          positions: positions
            .split(/[,、，]/)
            .map((p) => p.trim())
            .filter(Boolean),
          rank: rank.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? (recruit ? "保存に失敗しました" : "投稿に失敗しました"));
      router.push(`/recruits/${data.recruit.id}`);
      router.refresh();
    } catch (err) {
      setError(apiErrorMessage(err));
      setSubmitting(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, md: 4 }, maxWidth: 640, mx: "auto" }}>
      <Typography variant="h2" sx={{ mb: 3 }}>
        {recruit ? "メンバー募集を編集" : "メンバー募集を投稿"}
      </Typography>
      <Stack component="form" spacing={2.5} onSubmit={handleSubmit}>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField
          select
          required
          label="ゲーム"
          value={gameId}
          onChange={(e) => setGameId(e.target.value)}
        >
          {gameMenuItems(games, (g) => g.id)}
        </TextField>
        <TextField
          required
          label="タイトル"
          placeholder="例: 【プラチナ帯】コンペ固定メンバー募集"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          slotProps={{ htmlInput: { maxLength: RECRUIT_LIMITS.title } }}
        />
        <TextField
          required
          multiline
          minRows={4}
          label="募集内容"
          placeholder="活動時間帯、求めるロール、VCの有無などを書きましょう"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          slotProps={{ htmlInput: { maxLength: RECRUIT_LIMITS.body } }}
        />
        <TextField
          label="募集ポジション（カンマ区切り）"
          placeholder="例: イニシエーター, センチネル"
          value={positions}
          onChange={(e) => setPositions(e.target.value)}
          helperText={`${RECRUIT_LIMITS.positions}個まで、1つ${RECRUIT_LIMITS.position}文字以内`}
        />
        <TextField
          label="ランク帯（任意）"
          placeholder="例: プラチナ〜ダイヤ"
          value={rank}
          onChange={(e) => setRank(e.target.value)}
          slotProps={{ htmlInput: { maxLength: RECRUIT_LIMITS.rank } }}
        />
        <Stack direction="row" spacing={1.5} sx={{ justifyContent: "flex-end" }}>
          <Button onClick={() => router.back()} disabled={submitting}>
            キャンセル
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={submitting || !gameId || !title.trim() || !body.trim()}
          >
            {recruit ? "保存" : "投稿する"}
          </Button>
        </Stack>
      </Stack>
    </Paper>
  );
}
