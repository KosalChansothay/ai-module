import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Homelab AI — Service Playground",
  description:
    "Homelab AI service playground: try speech recognition, OCR, and more from one place.",
};

const themeScript = `(function(){try{var t=localStorage.getItem('demo-theme');if(t!=='dark'&&t!=='light'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
