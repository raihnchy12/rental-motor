import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateCloudinarySignature } from "@/lib/cloudinary";

const uploadSchema = z.object({
  filename: z.string(),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
  size: z.number().max(2 * 1024 * 1024, "Ukuran file maksimal 2MB"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = uploadSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const folder = "rental-motor/ktp-sim";
    const authData = generateCloudinarySignature(folder);

    return NextResponse.json(authData);
  } catch (error) {
    return NextResponse.json({ error: "Terjadi kesalahan server" }, { status: 500 });
  }
}
