import pako from "pako";

function urlParameters(errorMessage: string) {
  try {
    return new URL(window.location.href).searchParams;
  } catch (error) {
    console.error(errorMessage, error);
    return null;
  }
}

export function extractCodeFromURL() {
  return urlParameters("Error extracting code from URL:")?.get("code") || null;
}

export function hasCodeParameter() {
  return (
    urlParameters("Error checking for code parameter:")?.has("code") ?? false
  );
}

export function decodeBase64(encoded: string): string {
  try {
    if (!encoded || typeof encoded !== "string") {
      throw new Error(
        "Invalid input: string is null, undefined, or not a string",
      );
    }
    const text = encoded.trim();
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text))
      throw new Error("Invalid Base64 format");
    return atob(text);
  } catch (error) {
    throw new Error(`Base64 decoding failed: ${(error as Error).message}`);
  }
}

export function processURLCodeParameter(encoded: string): string | null {
  if (!encoded) return null;
  let code = encoded;
  try {
    code = decodeBase64(encoded);
    return code.startsWith("\x1f\x8b")
      ? pako.ungzip(
          Uint8Array.from(code, (byte) => byte.charCodeAt(0)),
          { to: "string" },
        )
      : code;
  } catch {
    // A malformed gzip retains the Base64-decoded bytes unless URI decoding
    // changes the original value. Plain URL text starts with the original.
    try {
      const decoded = decodeURIComponent(encoded);
      return decoded === encoded ? code : decoded;
    } catch {
      return code;
    }
  }
}
