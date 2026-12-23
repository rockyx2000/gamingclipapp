import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import Typography from "@mui/material/Typography";
import { getCurrentUser } from "@/lib/auth";
import { listGames } from "@/lib/games";
import { getRecruit } from "@/lib/recruits";
import { LoginPrompt } from "@/components/LoginPrompt";
import { RecruitForm } from "@/components/RecruitForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "メンバー募集を編集" };

export default async function EditRecruitPage(props: PageProps<"/recruits/[id]/edit">) {
  const { id } = await props.params;
  const [recruit, user] = await Promise.all([getRecruit(id), getCurrentUser()]);
  if (!recruit) notFound();
  if (!user) {
    return <LoginPrompt message="募集を編集するにはログインしてください。" next={`/recruits/${id}/edit`} />;
  }
  if (user.id !== recruit.author.id) {
    return (
      <Paper variant="outlined" sx={{ p: 3, maxWidth: 480, mx: "auto", textAlign: "center" }}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          この募集を編集できるのは募集した人だけです。
        </Typography>
        <Link href={`/recruits/${id}`} style={{ textDecoration: "none" }}>
          <Button variant="outlined">募集に戻る</Button>
        </Link>
      </Paper>
    );
  }
  return <RecruitForm recruit={recruit} games={await listGames()} />;
}
