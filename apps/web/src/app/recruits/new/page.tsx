import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { listGames } from "@/lib/games";
import { LoginPrompt } from "@/components/LoginPrompt";
import { RecruitForm } from "@/components/RecruitForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "メンバー募集を投稿" };

export default async function NewRecruitPage() {
  if (!(await getCurrentUser())) {
    return <LoginPrompt message="募集を投稿するにはログインしてください。" next="/recruits/new" />;
  }
  return <RecruitForm games={await listGames()} />;
}
