import type { Metadata } from "next";
import { Montserrat, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SessionHandler } from "@/components/auth/session-handler";

const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Colegio de Escribanos de Salta",
  description: "Sistema de gestión notarial para el Colegio de Escribanos de Salta.",
  keywords: ["Notaría", "Trámites", "Gestión", "Legal", "Documentos", "Digital"],
  authors: [{ name: "Agustín Jesús Navarr León" }],
  icons: {
    icon: "/logo.svg",
  },
  openGraph: {
    title: "Notaría Digital",
    description: "Sistema de gestión de trámites notariales",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Notaría Digital",
    description: "Sistema de gestión de trámites notariales",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className={`${montserrat.variable} ${geistMono.variable} antialiased`}>
        <SessionHandler /> {/* Agregar el componente aquí */}
        {children}
      </body>
    </html>
  );
}