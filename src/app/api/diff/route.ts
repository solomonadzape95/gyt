import { NextResponse } from "next/server";
import { GoogleGenerativeAI, type Part } from "@google/generative-ai";
import {
  ensureIdStability,
  parseSceneJsonResponse,
  validateDiffRequest,
  validateSceneJson,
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
All bbox values are normalized to [0, 1]. Do not wrap the JSON in prose or
markdown fences.`;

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

  const parsed = validateDiffRequest(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const { imageA, sceneA, imageB, spacePreset, vlmInstruction } = parsed.value;

  const parts: Part[] = [];
  if (imageA && sceneA) {
    parts.push({ inlineData: { mimeType: "image/webp", data: imageA } });
    parts.push({
      text: `BEFORE image.

The objects and IDs already known in this space are:
${JSON.stringify(sceneA.objects, null, 2)}

Preserve these exact id values. Never rename an existing object. If an
object is present but in a different position, keep its id and set
status "moved". If an object from the BEFORE image is absent, keep its id
and set status "missing".`,
    });
  }

  parts.push({ inlineData: { mimeType: "image/webp", data: imageB } });
  parts.push({
    text: sceneA
      ? `AFTER image. Compare it with the BEFORE image and return the updated
SceneJson. Use only these statuses:
- "present": unchanged
- "moved": same object, new position
- "added": object not present in BEFORE
- "missing": object from BEFORE that is absent in AFTER

For "missing" objects, keep their last known bbox. For all others, report
the bbox in the AFTER image.

${SCHEMA_INSTRUCTION}`
      : `This is the first snapshot of the space. Detect every object and set
all statuses to "present".

${SCHEMA_INSTRUCTION}`,
  });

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

    const stabilized = ensureIdStability(sceneA, {
      ...sceneResult.value,
      spacePreset,
      capturedAt: new Date().toISOString(),
    });

    // Re-validate after stabilization so the response contract always holds.
    const finalResult = validateSceneJson(stabilized);
    if (!finalResult.ok) {
      return NextResponse.json(
        { error: `diff result failed validation: ${finalResult.error}` },
        { status: 400 }
      );
    }

    return NextResponse.json(finalResult.value);
  } catch (error) {
    // Provider errors may contain request or account details; log them
    // server-side and return a generic message to the client.
    console.error("[/api/diff] Gemini request failed:", error);
    return NextResponse.json(
      { error: "Gemini request failed" },
      { status: 502 }
    );
  }
}
