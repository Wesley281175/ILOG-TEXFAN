"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import Link from "next/link";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { AlertCircle } from "lucide-react";
import { FcGoogle } from "react-icons/fc";
import { FaApple, FaGithub } from "react-icons/fa";
import { MdBolt } from "react-icons/md";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const signUpSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome (mínimo 2 caracteres)."),
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(8, "A senha deve ter pelo menos 8 caracteres."),
});

const signInSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(8, "A senha deve ter pelo menos 8 caracteres."),
});

type SignUpFormData = z.infer<typeof signUpSchema>;
type SignInFormData = z.infer<typeof signInSchema>;

type AuthButtons = {
  google?: { enable?: boolean; onGoogleClickedButton?: () => void };
  gitHub?: { enable?: boolean; onGitHubClickedButton?: () => void };
  apple?: { enable?: boolean; onAppleClickedButton?: () => void };
};

type BaseAuthFormProps = {
  className?: string;
  buttonElement?: {
    text?: string;
    attributes?: ButtonHTMLAttributes<HTMLButtonElement>;
  };
  urls?: {
    termsOfService?: string;
    privacyOfPolicy?: string;
    signInFooterLink?: string;
    signUpFooterLink?: string;
  };
  showTermsAgrement?: boolean;
  authButtons?: AuthButtons;
  appName?: string;
  iconApp?: ReactNode;
  formError?: string;
  formNotice?: string;
  isSubmitting?: boolean;
};

type SignUpFormProps = BaseAuthFormProps & {
  authForm: "signUp";
  onSubmit?: (values: SignUpFormData) => void | Promise<void>;
};

type SignInFormProps = BaseAuthFormProps & {
  authForm: "signIn";
  onSubmit?: (values: SignInFormData) => void | Promise<void>;
};

type AuthFormProps = SignUpFormProps | SignInFormProps;

export function AuthForm(props: AuthFormProps): React.JSX.Element {
  if (props.authForm === "signUp") return <SignUpForm {...props} />;
  return <SignInForm {...props} />;
}

function FormShell({
  children,
  appName,
  iconApp,
  className,
  formError,
  formNotice,
  heading,
}: {
  children: ReactNode;
  appName: string;
  iconApp: ReactNode;
  className: string;
  formError?: string;
  formNotice?: string;
  heading: string;
}): React.JSX.Element {
  return (
    <section
      className={`max-w-lg w-full space-y-8 border bg-white p-8 shadow-md dark:bg-neutral-900 sm:rounded-2xl ${className}`}
    >
      <div className="text-center">
        <Link href="/" className="inline-flex items-center justify-center gap-2">
          <span className="flex items-center justify-center text-primary">{iconApp}</span>
          <span className="text-xl font-medium">{appName}</span>
        </Link>
        <h1 className="mt-8 text-3xl font-semibold">{heading}</h1>
      </div>
      {formError && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {formError}
        </p>
      )}
      {formNotice && (
        <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-800">
          {formNotice}
        </p>
      )}
      {children}
    </section>
  );
}

function SocialButtons({ buttons, disabled }: { buttons?: AuthButtons; disabled: boolean }): React.JSX.Element | null {
  const providers = [
    { key: "google", enabled: buttons?.google?.enable ?? false, label: "Google", icon: <FcGoogle className="h-5 w-5" />, onClick: buttons?.google?.onGoogleClickedButton },
    { key: "gitHub", enabled: buttons?.gitHub?.enable ?? false, label: "GitHub", icon: <FaGithub className="h-5 w-5" />, onClick: buttons?.gitHub?.onGitHubClickedButton },
    { key: "apple", enabled: buttons?.apple?.enable ?? false, label: "Apple", icon: <FaApple className="h-5 w-5" />, onClick: buttons?.apple?.onAppleClickedButton },
  ].filter((provider) => provider.enabled && provider.onClick);

  if (providers.length === 0) return null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        ou continue com
        <span className="h-px flex-1 bg-border" />
      </div>
      <div className="flex justify-center gap-3">
        {providers.map((provider) => (
          <Button
            key={provider.key}
            type="button"
            variant="outline"
            aria-label={`Continuar com ${provider.label}`}
            disabled={disabled}
            onClick={provider.onClick}
          >
            {provider.icon}
          </Button>
        ))}
      </div>
    </div>
  );
}

function Terms({
  enabled,
  appName,
  urls,
}: {
  enabled: boolean;
  appName: string;
  urls?: BaseAuthFormProps["urls"];
}): React.JSX.Element | null {
  if (!enabled) return null;
  return (
    <p className="text-center text-xs text-gray-500">
      Ao continuar, você concorda com os{" "}
      <a href={urls?.termsOfService || "#"} className="underline">Termos de Serviço</a>{" "}
      e a{" "}
      <a href={urls?.privacyOfPolicy || "#"} className="underline">Política de Privacidade</a>{" "}
      de {appName}.
    </p>
  );
}

function SignUpForm({
  buttonElement,
  urls,
  showTermsAgrement = false,
  className = "",
  authButtons,
  appName = "ILOG TEXFAN",
  iconApp = <MdBolt className="text-2xl" />,
  formError,
  formNotice,
  isSubmitting = false,
  onSubmit,
}: SignUpFormProps): React.JSX.Element {
  const { register, handleSubmit, formState: { errors } } = useForm<SignUpFormData>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  return (
    <FormShell
      appName={appName}
      iconApp={iconApp}
      className={className}
      formError={formError}
      formNotice={formNotice}
      heading="Criar conta"
    >
      <form onSubmit={handleSubmit(async (values) => onSubmit?.(values))} className="mx-auto w-[90%] space-y-3">
        <div>
          <Input {...register("name")} autoComplete="name" required placeholder="Nome completo" />
          {errors.name && <FieldError>{errors.name.message}</FieldError>}
        </div>
        <div>
          <Input {...register("email")} type="email" autoComplete="email" required placeholder="E-mail" />
          {errors.email && <FieldError>{errors.email.message}</FieldError>}
        </div>
        <div>
          <Input {...register("password")} type="password" autoComplete="new-password" minLength={8} required placeholder="Senha (mínimo 8 caracteres)" />
          {errors.password && <FieldError>{errors.password.message}</FieldError>}
        </div>
        <Button
          {...buttonElement?.attributes}
          type="submit"
          disabled={isSubmitting || Boolean(buttonElement?.attributes?.disabled)}
          className="h-10 w-full rounded-3xl"
        >
          {isSubmitting ? "Criando conta…" : buttonElement?.text ?? "Criar conta"}
        </Button>
      </form>
      <SocialButtons buttons={authButtons} disabled={isSubmitting} />
      <Terms enabled={showTermsAgrement} appName={appName} urls={urls} />
      <p className="text-center text-xs text-gray-600">
        Já tem uma conta?{" "}
        <Link href={urls?.signInFooterLink || "/login"} className="font-medium text-primary hover:underline">Entrar</Link>
      </p>
    </FormShell>
  );
}

function SignInForm({
  buttonElement,
  urls,
  showTermsAgrement = false,
  className = "",
  authButtons,
  appName = "ILOG TEXFAN",
  iconApp = <MdBolt className="text-2xl" />,
  formError,
  formNotice,
  isSubmitting = false,
  onSubmit,
}: SignInFormProps): React.JSX.Element {
  const { register, handleSubmit, formState: { errors } } = useForm<SignInFormData>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  return (
    <FormShell
      appName={appName}
      iconApp={iconApp}
      className={className}
      formError={formError}
      formNotice={formNotice}
      heading="Bem-vindo de volta"
    >
      <form onSubmit={handleSubmit(async (values) => onSubmit?.(values))} className="mx-auto w-[90%] space-y-3">
        <div>
          <Input {...register("email")} type="email" autoComplete="email" required placeholder="E-mail" />
          {errors.email && <FieldError>{errors.email.message}</FieldError>}
        </div>
        <div>
          <Input {...register("password")} type="password" autoComplete="current-password" minLength={8} required placeholder="Senha" />
          {errors.password && <FieldError>{errors.password.message}</FieldError>}
        </div>
        <Button
          {...buttonElement?.attributes}
          type="submit"
          disabled={isSubmitting || Boolean(buttonElement?.attributes?.disabled)}
          className="h-10 w-full rounded-3xl"
        >
          {isSubmitting ? "Entrando…" : buttonElement?.text ?? "Entrar"}
        </Button>
      </form>
      <SocialButtons buttons={authButtons} disabled={isSubmitting} />
      <Terms enabled={showTermsAgrement} appName={appName} urls={urls} />
      <p className="text-center text-xs text-gray-600">
        Ainda não tem uma conta?{" "}
        <Link href={urls?.signUpFooterLink || "/register"} className="font-medium text-primary hover:underline">Criar conta</Link>
      </p>
    </FormShell>
  );
}

function FieldError({ children }: { children?: ReactNode }): React.JSX.Element {
  return (
    <span className="mt-1 flex items-center gap-1 px-3 text-xs text-destructive">
      <AlertCircle className="h-3 w-3" />
      {children}
    </span>
  );
}
