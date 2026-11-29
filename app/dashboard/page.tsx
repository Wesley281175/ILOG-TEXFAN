"use client";

import { useRouter } from "next/navigation";
import { useSupabaseAuth } from "@/app/sesssionProviders";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";

export default function Dashboard() {
  const { user, client, loading } = useSupabaseAuth();
  const router = useRouter();

  async function handleSignOut() {
    if (!client) return;
    const { error } = await client.auth.signOut();
    if (!error) {
      router.replace("/login");
      router.refresh();
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p role="status">Carregando sessão…</p>
      </main>
    );
  }

  if (!user) return null;

  const displayName =
    user.user_metadata?.full_name ?? user.user_metadata?.name ?? user.email ?? "Usuário";
  const avatarUrl = user.user_metadata?.avatar_url as string | undefined;

  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-gray-100 p-6">
      <Card className="w-full max-w-[400px] flex flex-col items-center gap-4 p-6 shadow-lg">
        <CardHeader className="flex flex-col items-center gap-2">
          <Avatar className="w-24 h-24">
            {avatarUrl ? (
              <AvatarImage src={avatarUrl} alt={displayName} />
            ) : (
              <AvatarFallback>{displayName[0]?.toUpperCase() ?? "U"}</AvatarFallback>
            )}
          </Avatar>
          <CardTitle className="text-xl text-center">{displayName}</CardTitle>
          <CardDescription className="text-center text-gray-500">
            {user.email}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center w-full">
          <Button
            variant="destructive"
            onClick={handleSignOut}
            className="w-full"
          >
            Sair
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
