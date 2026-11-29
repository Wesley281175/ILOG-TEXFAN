import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Toaster } from "react-hot-toast";
import AuthProvider from "./sesssionProviders";
import { ThemeProvider } from "./theme-provider";
import ReactQueryProvider from "./reactQueryProvider";
import PwaRegister from "./pwa-register";

export const metadata: Metadata = {
  metadataBase: new URL("https://ilog-texfan-oficial.vercel.app"),
  title: "ILOG | Logística Integrada TEXFAN",
  description: "Operação de coletas e entregas da TEXFAN com visibilidade, continuidade offline e controle por perfil.",
  applicationName: "ILOG TEXFAN",
  manifest: "/manifest.webmanifest",
  keywords: ["ILOG", "TEXFAN", "logística", "coletas", "entregas"],
  openGraph: {
    title: "ILOG | Logística Integrada TEXFAN",
    description: "Da programação à comprovação, uma camada operacional feita para a realidade da TEXFAN.",
    type: "website",
    locale: "pt_BR",
  },
};

export const viewport: Viewport = {
  themeColor: "#123c35",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className="relative min-h-screen font-sans antialiased">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
          <ReactQueryProvider>
            <AuthProvider>{children}</AuthProvider>
            <Toaster />
            <PwaRegister />
          </ReactQueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
