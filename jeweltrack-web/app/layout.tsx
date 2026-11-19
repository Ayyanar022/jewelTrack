import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Outfit, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

const fontSans = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
  weight: ["300", "400", "500", "600", "700", "800"],
});

const fontHeading = Outfit({
  variable: "--font-heading",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700", "800", "900"],
});

const fontMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://jeweltrack.in"),
  title: {
    default: "JewelTrack - Jewellery Billing & Shop Management Software",
    template: "%s | JewelTrack",
  },
  description:
    "Fast counter billing, 22K/18K/Silver daily market rates auto-sync, GST tax invoices, thermal printing, old gold exchange, gold schemes, and jewellery loan management.",
  applicationName: "JewelTrack",
  keywords: [
    "jewellery billing software",
    "jewellery erp",
    "gold rate billing",
    "jeweltrack",
    "gold loan management software",
    "jewellery pos software india",
    "gold scheme management",
    "old gold billing software",
  ],
  authors: [{ name: "JewelTrack" }],
  creator: "JewelTrack",
  publisher: "JewelTrack",
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: "https://jeweltrack.in",
    siteName: "JewelTrack",
    title: "JewelTrack - Smart Jewellery Billing & ERP Software",
    description:
      "Modern retail ERP built for jewellery stores across India. High-speed counter billing, daily gold rate auto-sync, GST invoices, gold loans, and scheme ledger.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "JewelTrack - Smart Jewellery Billing & Retail ERP",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "JewelTrack - Smart Jewellery Billing & ERP Software",
    description:
      "High-speed counter billing, daily gold rate auto-sync, GST invoices, and gold loans for jewellery stores across India.",
    images: ["/og-image.png"],
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "48x48" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#090D16",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${fontSans.variable} ${fontHeading.variable} ${fontMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans" suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
