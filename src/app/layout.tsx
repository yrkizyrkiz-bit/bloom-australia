import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { inter, playfair } from "@/lib/fonts";
import { MetaPixel } from "@/components/analytics/MetaPixel";
import { GoogleAnalytics } from "@/components/analytics/GoogleAnalytics";
import { InviteCapture } from "@/components/portal/referral/InviteCapture";
import {
  DEFAULT_OG_IMAGE,
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_WIDTH,
  SANATIVE_DEFINITION_SNIPPET,
  SANATIVE_DEFINITION_TEXT,
} from "@/lib/seo/site";
import "./globals.css";

/** Match Netlify production viewport — do not add maximumScale/userScalable overrides. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#34412f",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://sanative.com.au"),
  title: {
    default: "Sanative | Doctor-Led Health Check Australia",
    template: "%s",
  },
  description: SANATIVE_DEFINITION_SNIPPET,
  applicationName: "Sanative",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Sanative",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/icons/sanative-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/sanative-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/sanative-180.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    locale: "en_AU",
    url: "https://sanative.com.au",
    siteName: "Sanative",
    title: "Sanative | Doctor-Led Health Check Australia",
    description: SANATIVE_DEFINITION_SNIPPET,
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: DEFAULT_OG_IMAGE_WIDTH,
        height: DEFAULT_OG_IMAGE_HEIGHT,
        alt: "Sanative 85+ biomarker blood test",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Sanative | Doctor-Led Health Check Australia",
    description: SANATIVE_DEFINITION_SNIPPET,
    images: [DEFAULT_OG_IMAGE],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": ["Organization", "MedicalOrganization"],
      "@id": "https://sanative.com.au/#organization",
      name: "Sanative",
      url: "https://sanative.com.au",
      logo: "https://sanative.com.au/icons/sanative-512.png",
      description: SANATIVE_DEFINITION_TEXT,
      areaServed: {
        "@type": "Country",
        name: "Australia",
      },
      medicalSpecialty: ["Metabolic health", "Preventive medicine"],
      sameAs: [],
    },
    {
      "@type": "WebSite",
      "@id": "https://sanative.com.au/#website",
      url: "https://sanative.com.au",
      name: "Sanative",
      publisher: { "@id": "https://sanative.com.au/#organization" },
      inLanguage: "en-AU",
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${playfair.variable}`}
    >
      <body className="font-sans antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationJsonLd),
          }}
        />
        <Suspense fallback={null}>
          <MetaPixel />
          <GoogleAnalytics />
        </Suspense>
        <InviteCapture />
        {children}
      </body>
    </html>
  );
}
