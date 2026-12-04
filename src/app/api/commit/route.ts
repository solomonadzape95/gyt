import { NextResponse } from "next/server";
import { GoogleGenerativeAI, type Part } from "@google/generative-ai";
import {
  parseSceneJsonResponse,
  validateCommitRequest,
} from "@/lib/validateScene";

export const runtime = "nodejs";

const MODEL = "gemini-2.5-flash";

const SCHEMA_INSTRUCTION = `Return ONLY a JSON object with this exact shape:
{
  "spacePreset": "desk" | "airbnb" | "workshop" | "retail",
  "capturedAt": "<ISO 8601 timestamp>",
  "objects": [
    {
      "id": "obj_001",
      "label": "<human-readable object name>",
      "zone": "<spatial region>",
      "status": "present" | "moved" | "added" | "missing",
      "bbox": [x, y, w, h]
    }
  ]
}
All bbox values are normalized to the range [0, 1]. Use ids of the form
"obj_001", "obj_002", ... in detection order. Do not wrap the JSON in prose
or markdown fences.`;

export async function POST(request: Request): Promise<NextResponse> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured" },
      { status: 500 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const parsed = validateCommitRequest(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const { image, spacePreset, vlmInstruction } = parsed.value;
  const parts: Part[] = [
    { inlineData: { mimeType: "image/webp", data: image } },
    {
      text: `Analyze this image and detect every distinct object in the space.

${SCHEMA_INSTRUCTION}

All detected objects must have status "present". This is a fresh snapshot,
not a comparison.`,
    },
  ];

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: MODEL,
      systemInstruction: vlmInstruction,
    });

    const result = await model.generateContent({
      contents: [{ role: "user", parts }],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    });

    const sceneResult = parseSceneJsonResponse(result.response.text());
    if (!sceneResult.ok) {
      return NextResponse.json(
        { error: `model response failed validation: ${sceneResult.error}` },
        { status: 400 }
      );
    }

    // The request context is authoritative for preset and capture time.
    return NextResponse.json({
      ...sceneResult.value,
      spacePreset,
      capturedAt: new Date().toISOString(),
    });
  } catch (error) {
    // Provider errors may contain request or account details; log them
    // server-side and return a generic message to the client.
    console.error("[/api/commit] Gemini request failed:", error);
    return NextResponse.json(
      { error: "Gemini request failed" },
      { status: 502 }
    );
  }
}
