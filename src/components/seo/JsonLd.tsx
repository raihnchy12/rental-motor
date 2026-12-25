export interface LocalBusinessJsonLd {
  "@context": "https://schema.org";
  "@type": "LocalBusiness";
  name: string;
  url: string;
  telephone?: string;
  address: {
    "@type": "PostalAddress";
    addressLocality: string;
    addressRegion: string;
    addressCountry: string;
  };
  priceRange: string;
}

export interface ProductJsonLd {
  "@context": "https://schema.org";
  "@type": "Product";
  name: string;
  description: string;
  brand: {
    "@type": "Brand";
    name: string;
  };
  offers: {
    "@type": "Offer";
    price: number;
    priceCurrency: "IDR";
    availability: "https://schema.org/InStock" | "https://schema.org/OutOfStock";
    url: string;
  };
}

export type JsonLdData = LocalBusinessJsonLd | ProductJsonLd;

export function JsonLd({ data }: { data: JsonLdData }) {
  const safeJson = JSON.stringify(data).replace(/</g, "\\u003c");

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJson }} />;
}
