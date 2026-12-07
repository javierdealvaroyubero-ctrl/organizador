import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/AppShell";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "Organizador",
  description: "Organización personal: calendario, objetivos, estudios y entrenamientos.",
  // Instalada en el iPhone («Añadir a pantalla de inicio») se abre sin la barra de Safari
  appleWebApp: { capable: true, title: "Organizador", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#4f46e5" };
/** El asistente se abre desde cualquier pantalla y la IA puede tardar al encadenar varias consultas. */
export const maxDuration = 300;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={inter.variable}>
      <body className="font-sans">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
