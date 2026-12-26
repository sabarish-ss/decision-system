import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Decision Systems — Single-Pass Probability Scoring",
  description:
    "Interactive workbench for calibrated single-pass probability scoring (yes_no, pick_one, rate), confidence gates, and live audit logging.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#0d1117] text-[#e6edf3]">{children}</body>
    </html>
  );
}
