import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Motor Fiscal — Configuração fiscal",
  description: "Configuração fiscal do seu estabelecimento junto ao Motor Fiscal.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body className="min-h-screen font-sans antialiased">
        <div className="flex min-h-screen flex-col">
          <header className="border-b border-neutral-200 bg-white">
            <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 py-4">
              <span className="inline-flex size-7 items-center justify-center rounded-lg bg-graphite-900 text-xs font-bold text-brand-400">
                MF
              </span>
              <span className="text-sm font-semibold text-neutral-900">Motor Fiscal</span>
            </div>
          </header>
          <main className="flex flex-1 justify-center px-4 py-8 sm:py-12">
            <div className="w-full max-w-2xl">{children}</div>
          </main>
          <footer className="px-4 py-6 text-center text-xs text-neutral-400">
            Ambiente seguro de configuração fiscal — não compartilhe este link.
          </footer>
        </div>
      </body>
    </html>
  );
}
