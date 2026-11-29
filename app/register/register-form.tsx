"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { AuthForm } from "../components/authForm";
import { useSupabaseAuth } from "../sesssionProviders";
import { safeRedirectPath } from "@/lib/supabase/redirect";
import type { Provider } from "@supabase/supabase-js";

export const RegisterForm = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { client } = useSupabaseAuth();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const callbackUrl = safeRedirectPath(searchParams.get("callbackUrl"));

  async function handleSubmit(values: { name: string; email: string; password: string }) {
    if (!client) {
      setError("Supabase não configurado. Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY.");
      return;
    }

    setSubmitting(true);
    setError("");
    setNotice("");
    const emailRedirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(callbackUrl)}`;
    const { data, error: signUpError } = await client.auth.signUp({
      email: values.email.trim().toLowerCase(),
      password: values.password,
      options: {
        data: { full_name: values.name.trim() },
        emailRedirectTo,
      },
    });

    if (signUpError) {
      setError(signUpError.message);
      toast.error("Não foi possível criar a conta.");
      setSubmitting(false);
      return;
    }

    if (data.session) {
      toast.success("Conta criada com sucesso.");
      router.replace(callbackUrl);
      router.refresh();
      setSubmitting(false);
      return;
    }

    setNotice("Conta criada. Confira seu e-mail e confirme o cadastro antes de entrar.");
    toast.success("Cadastro iniciado. Verifique seu e-mail.");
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
      toast.error("Não foi possível iniciar o cadastro pelo provedor.");
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-neutral-50 px-4 py-8 dark:bg-neutral-950">
      <AuthForm
        className="shadow-none"
        onSubmit={handleSubmit}
        authForm="signUp"
        isSubmitting={submitting}
        formError={error}
        formNotice={notice}
        buttonElement={{ text: "Criar conta", attributes: { disabled: submitting } }}
        urls={{ signInFooterLink: "/login" }}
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
