/**
 * Extracts a JSON string from a larger block of text.
 * Handles cases where LLMs wrap JSON in markdown code blocks like ```json ... ```
 * or include preamble/postamble text.
 */
export function extractJson(text: string): string {
  // Strip markdown code fences if present
  let cleaned = text.replace(/```(?:json)?\s*/gi, "").replace(/```/g, "").trim();

  // Find the first { or [ and the last } or ]
  const firstBrace = cleaned.indexOf("{");
  const firstBracket = cleaned.indexOf("[");
  const lastBrace = cleaned.lastIndexOf("}");
  const lastBracket = cleaned.lastIndexOf("]");

  let startIndex = -1;
  let endIndex = -1;

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    startIndex = firstBrace;
    endIndex = lastBrace;
  } else if (firstBracket !== -1) {
    startIndex = firstBracket;
    endIndex = lastBracket;
  }

  if (startIndex !== -1 && endIndex !== -1 && endIndex >= startIndex) {
    cleaned = cleaned.substring(startIndex, endIndex + 1);
  }

  return cleaned;
}

/**
 * Safely parses an array from an LLM response.
 * Provides fail-open behavior by returning a fallback value if parsing fails.
 */
export function safeParseArray<T>(
  responseContent: any,
  fallback: T[]
): T[] {
  try {
    const rawText =
      typeof responseContent === "string"
        ? responseContent
        : Array.isArray(responseContent)
        ? responseContent.map((c: any) => ("text" in c ? c.text : "")).join("")
        : String(responseContent);

    const jsonStr = extractJson(rawText);
    const parsed = JSON.parse(jsonStr);

    if (Array.isArray(parsed)) {
      return parsed as T[];
    }
  } catch (err) {
    console.warn("[jsonParser] Failed to parse array, using fallback:", err);
  }
  return fallback;
}

/**
 * Safely parses an object from an LLM response.
 * Provides fail-open behavior by returning a fallback value if parsing fails.
 */
export function safeParseObject<T>(
  responseContent: any,
  fallback: T
): T {
  try {
    const rawText =
      typeof responseContent === "string"
        ? responseContent
        : Array.isArray(responseContent)
        ? responseContent.map((c: any) => ("text" in c ? c.text : "")).join("")
        : String(responseContent);

    const jsonStr = extractJson(rawText);
    const parsed = JSON.parse(jsonStr);

    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as T;
    }
  } catch (err) {
    console.warn("[jsonParser] Failed to parse object, using fallback:", err);
  }
  return fallback;
}
