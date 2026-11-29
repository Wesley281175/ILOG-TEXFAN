import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { Toaster } from "react-hot-toast";
import AuthProvider from "./sesssionProviders";
import { ThemeProvider } from "./theme-provider";
import ReactQueryProvider from "./reactQueryProvider";

export const metadata: Metadata = {
  title: "ilog-|-inteligência-de-logística-integrada-|-texfan App",
  description: "Sistema de inteligência logística TEXFAN",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="relative min-h-screen font-sans antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <ReactQueryProvider>
            <AuthProvider>{children}</AuthProvider>
            <Toaster />
          </ReactQueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
