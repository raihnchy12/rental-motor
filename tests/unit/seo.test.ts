import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/env", () => ({
  publicEnv: {
    NEXT_PUBLIC_BASE_URL: "https://rentalmotor.test",
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
  },
  serverEnv: {},
}));

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { JsonLd, type LocalBusinessJsonLd } from "@/components/seo/JsonLd";

const mockGetAllActiveSlugs = vi.fn<() => Promise<string[]>>();

vi.mock("@/server/queries/unit", () => ({
  getAllActiveSlugs: () => mockGetAllActiveSlugs(),
}));

describe("CAT-003: SEO (robots, sitemap, JsonLd)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("robots() memblokir /admin, /api, /booking dan mengarah ke sitemap.xml", () => {
    const res = robots();
    expect(res.sitemap).toMatch(/\/sitemap\.xml$/);
    expect(res.host).toBeTruthy();

    const rules = Array.isArray(res.rules) ? res.rules : [res.rules];
    expect(rules[0]?.disallow).toEqual(["/admin", "/api", "/booking"]);
  });

  it("sitemap() menyertakan route statis dan route dinamis /motor/[slug]", async () => {
    mockGetAllActiveSlugs.mockResolvedValue(["beat-ab1234cd", "nmax-ab5678ef"]);

    const res = await sitemap();
    const urls = res.map((entry) => entry.url);

    expect(urls.some((u) => u.endsWith("/motor"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/motor/beat-ab1234cd"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/motor/nmax-ab5678ef"))).toBe(true);
    expect(res[0]?.priority).toBe(1.0);
  });

  it("sitemap() tetap mengembalikan route statis jika DB error", async () => {
    mockGetAllActiveSlugs.mockRejectedValue(new Error("DB unreachable"));

    const res = await sitemap();
    expect(res.length).toBe(2);
  });

  it("JsonLd meng-escape karakter < untuk mencegah XSS </script>", () => {
    const data: LocalBusinessJsonLd = {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: "Rental </script><script>alert(1)</script>",
      url: "http://localhost:3000",
      address: {
        "@type": "PostalAddress",
        addressLocality: "Yogyakarta",
        addressRegion: "DI Yogyakarta",
        addressCountry: "ID",
      },
      priceRange: "$$",
    };

    const el = JsonLd({ data });
    const html = el.props.dangerouslySetInnerHTML.__html as string;

    expect(html).not.toContain("</script>");
    expect(html).toContain("\\u003c/script>");
  });
});
