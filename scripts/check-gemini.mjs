/**
 * Live Gemini smoke test.
 *
 * Usage:
 *   GEMINI_API_KEY=... npm run verify:gemini
 * or fill GEMINI_API_KEY in .env.local and run `npm run verify:gemini`.
 *
 * Sends the bundled demo frame to gemini-2.5-flash and requires a JSON reply.
 */
import { readFile } from "node:fs/promises";
import { GoogleGenerativeAI } from "@google/generative-ai";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error(
    "GEMINI_API_KEY is not set. Add it to .env.local or export it before running."
  );
  process.exit(1);
}

const frame = await readFile(
  new URL("../public/demo/frame-baseline.webp", import.meta.url)
);
const image = frame.toString("base64");

try {
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: "gemini-2.5-flash",
    systemInstruction: "You are a smoke test. Reply with JSON only.",
  });

  const result = await model.generateContent({
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType: "image/webp", data: image } },
          {
            text: 'If you received an image, return exactly {"ok":true}.',
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0,
    },
  });

  const text = result.response.text();
  JSON.parse(text);
  console.log("Gemini 2.5 Flash responded with valid JSON.");
  console.log(text.slice(0, 300));
} catch (error) {
  console.error(
    "Gemini smoke test failed:",
    error instanceof Error ? error.message : error
  );
  process.exit(1);
}
