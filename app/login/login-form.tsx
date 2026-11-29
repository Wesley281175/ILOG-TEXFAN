"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { AuthForm } from "../components/authForm";
import { useSupabaseAuth } from "../sesssionProviders";
import { safeRedirectPath } from "@/lib/supabase/redirect";
import type { Provider } from "@supabase/supabase-js";

export const LoginForm = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { client } = useSupabaseAuth();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const callbackUrl = safeRedirectPath(searchParams.get("callbackUrl"));
  const authError = searchParams.get("authError");
  const initialError =
    authError === "configuration"
      ? "A autenticação ainda não está configurada. Defina a URL e a chave pública do projeto Supabase."
      : authError === "callback"
        ? "Não foi possível concluir a autenticação. Tente novamente."
        : "";

  async function handleSubmit(values: { email: string; password: string }) {
    if (!client) {
      setError("Supabase não configurado. Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY.");
      return;
    }

    setSubmitting(true);
    setError("");
    const { error: signInError } = await client.auth.signInWithPassword({
      email: values.email.trim().toLowerCase(),
      password: values.password,
    });

    if (signInError) {
      const message = "E-mail ou senha inválidos. Confira os dados e tente novamente.";
      setError(message);
      toast.error(message);
      setSubmitting(false);
      return;
    }

    toast.success("Acesso realizado com sucesso.");
    router.replace(callbackUrl);
    router.refresh();
    setSubmitting(false);
  }

  async function handleOAuth(provider: Provider) {
    if (!client) {
      setError("Supabase não configurado. Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY.");
      return;
    }

    setSubmitting(true);
    setError("");
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(callbackUrl)}`;
    const { error: oauthError } = await client.auth.signInWithOAuth({
      provider,
      options: { redirectTo },
    });

    if (oauthError) {
      setError(oauthError.message);
      toast.error("Não foi possível iniciar o login pelo provedor.");
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-neutral-50 px-4 py-8 dark:bg-neutral-950">
      <AuthForm
        className="shadow-none"
        onSubmit={handleSubmit}
        authForm="signIn"
        isSubmitting={submitting}
        formError={error || initialError}
        formNotice={searchParams.get("signout") === "true" ? "Você saiu da sua conta." : undefined}
        buttonElement={{ text: "Entrar", attributes: { disabled: submitting } }}
        urls={{ signUpFooterLink: "/register" }}
        showTermsAgrement={false}
        authButtons={{
          apple: { enable: false },
          gitHub: { enable: true, onGitHubClickedButton: () => void handleOAuth("github") },
          google: { enable: true, onGoogleClickedButton: () => void handleOAuth("google") },
        }}
      />
    </div>
  );
};
