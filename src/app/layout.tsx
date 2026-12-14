import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MeetFlow: The Champions' Arena — Plan Like a Captain. Execute Like a Champion.",
  description:
    "AI-powered productivity command centre. Convert meetings into actionable work, own your commitments, track season performance, and execute Main Event priorities.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      data-arena-mode="champions_arena"
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}
