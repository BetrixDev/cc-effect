type JsonLdProps = {
  data: object;
};

export function JsonLd({ data }: JsonLdProps) {
  const json = JSON.stringify(data).replaceAll("<", String.raw`\u003c`);

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
