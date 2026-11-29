import type { Metadata } from "next";
import {
  IBM_Plex_Mono,
  Inter,
  Lato,
  Manrope,
  Merriweather,
  Montserrat,
  Nunito,
  Open_Sans,
  Playfair,
  Plus_Jakarta_Sans,
  Poppins,
  Press_Start_2P,
  Raleway,
  Roboto,
  Geist,
  Source_Code_Pro,
  Google_Sans_Flex,
} from "next/font/google";
import "./globals.css";
import { Toaster } from "react-hot-toast";
import AuthProvider from "./sesssionProviders";
import { ThemeProvider } from "./theme-provider";
import ReactQueryProvider from "./reactQueryProvider";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["100", "200", "300", "400", "500", "600", "700", "800", "900"],
  variable: "--font-poppins",
});

const pixelFont = Press_Start_2P({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-pixel",
});

const ibmPlexMono = IBM_Plex_Mono({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-ibmplexmono",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const roboto = Roboto({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-roboto",
});

const openSans = Open_Sans({
  subsets: ["latin"],
  variable: "--font-open-sans",
});

const montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-montserrat",
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
});

const lato = Lato({
  weight: ["400", "700"],
  subsets: ["latin"],
  variable: "--font-lato",
});

const raleway = Raleway({
  subsets: ["latin"],
  variable: "--font-raleway",
});

const playfairDisplay = Playfair({
  subsets: ["latin"],
  variable: "--font-playfair",
});

const nunito = Nunito({
  subsets: ["latin"],
  variable: "--font-nunito",
});

const merriWeather = Merriweather({
  subsets: ["latin"],
  variable: "--font-merriWeather",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plusjakartasans",
});

const giest = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
});

const sourceCodePro = Source_Code_Pro({
  subsets: ["latin"],
  variable: "--font-sourcecodepro",
});

const googleSansFlex = Google_Sans_Flex({
  subsets: ["latin"],
  variable: "--font-googleSansFlex",
  weight: "400",
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: "ilog-|-inteligência-de-logística-integrada-|-texfan App", // Placeholder for title
  description: "Sistema de inteligência logística TEXFAN", // Placeholder for description
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${poppins.variable} 
        ${pixelFont.variable} 
        ${googleSansFlex.variable} 
        ${roboto.variable} ${openSans.variable} 
        ${montserrat.variable} ${raleway.variable} 
        ${lato.variable} ${playfairDisplay.variable} 
        ${plusJakarta.variable} ${inter.variable} 
        ${nunito.variable} ${merriWeather.variable} 
        ${manrope.variable} ${ibmPlexMono.variable} 
        ${plusJakartaSans.variable} ${giest.variable} 
        ${sourceCodePro.variable} 
        antialiased relative`}
      >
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
