import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MeetFlow — AI Meeting-to-Action Manager",
  description:
    "Transform meeting transcripts into structured summaries, decisions, blockers, and tracked action items powered by Google Gemini 4 Hydrogen.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
