import type { Metadata } from "next";
import { Hero } from "@/components/hero/hero";
import { JsonLd } from "@/components/json-ld";
import { appName, gitConfig } from "@/lib/shared";
import { siteDescription, siteTitle, siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: siteTitle },
  alternates: {
    canonical: "/",
    types: {
      "text/plain": "/llms.txt",
    },
  },
  openGraph: {
    type: "website",
    siteName: appName,
    locale: "en_US",
    url: "/",
    title: siteTitle,
    description: siteDescription,
  },
};

const repoUrl = `https://github.com/${gitConfig.user}/${gitConfig.repo}`;

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      name: appName,
      url: siteUrl,
      description: siteDescription,
      inLanguage: "en",
    },
    {
      "@type": "SoftwareSourceCode",
      "@id": `${siteUrl}/#software`,
      name: appName,
      description: siteDescription,
      url: siteUrl,
      codeRepository: repoUrl,
      programmingLanguage: ["TypeScript", "Lua"],
      runtimePlatform: "CC: Tweaked",
      author: { "@type": "Person", name: gitConfig.user, url: `https://github.com/${gitConfig.user}` },
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <JsonLd data={structuredData} />
      <Hero />
    </>
  );
}
