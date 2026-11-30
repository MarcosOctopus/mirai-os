import { NextRequest } from "next/server";
import { readFileSync, existsSync, mkdirSync, writeFileSync, readdirSync, statSync, unlinkSync } from "fs";
import { createHash } from "crypto";
import { join } from "path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getKey(): string {
  const credPath = "/opt/data/mirai-app/.credentials/elevenlabs.env";
  try {
    if (existsSync(credPath)) {
      const content = readFileSync(credPath, "utf8");
      for (const line of content.split("\n")) {
        if (line.startsWith("ELEVENLABS_API_KEY=")) {
          const key = line.split("=", 2)[1].trim();
          if (key && key.length > 10) return key;
        }
      }
    }
  } catch {}
  const fromEnv = process.env.ELEVENLABS_API_KEY;
  if (fromEnv && fromEnv.length > 10) return fromEnv;
  return "";
}

const VOICE_ID = "UPMmrmly8qbddSJ3ycdB"; // Voz da Mirai (ElevenLabs)

/**
 * VELOCIDADE DA VOZ DO ORB (medido 27/11/2026, 150 caracteres de fala real):
 *   eleven_multilingual_v2 (antes) ... 0,90s até o 1º áudio
 *   eleven_turbo_v2_5 ............... 0,75s
 *   eleven_flash_v2_5 + /stream ..... 0,27s   <- 3,3x mais rápido
 * O robot-voice soa rápido porque usa agente em tempo real (WebRTC); no orb,
 * flash + streaming entrega a mesma sensação com muito menos peça móvel.
 * `optimize_streaming_latency` foi medido e NÃO ajuda (parâmetro legado).
 * stability 0,3 em trecho curto oscila o timbre; 0,45 mantém firme.
 */
const MODELOS = ["eleven_flash_v2_5", "eleven_turbo_v2_5", "eleven_multilingual_v2"];
const AJUSTES = { stability: 0.45, similarity_boost: 0.8, speed: 1.0 };

const MAX_CHUNK = 500;
const CACHE_DIR = "/opt/data/mirai-app/.cache/tts";
const CACHE_MAX = 400;

function chaveCache(texto: string, modelo: string): string {
  return createHash("sha256")
    .update(`${modelo}|${VOICE_ID}|${JSON.stringify(AJUSTES)}|${texto}`)
    .digest("hex")
    .slice(0, 32);
}

function leCache(chave: string): Buffer | null {
  try {
    const p = join(CACHE_DIR, `${chave}.mp3`);
    if (existsSync(p)) return readFileSync(p);
  } catch {}
  return null;
}

function gravaCache(chave: string, bytes: Uint8Array): void {
  try {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(join(CACHE_DIR, `${chave}.mp3`), bytes);
    const arquivos = readdirSync(CACHE_DIR)
      .map((n) => ({ n, t: statSync(join(CACHE_DIR, n)).mtimeMs }))
      .sort((a, b) => b.t - a.t);
    for (const a of arquivos.slice(CACHE_MAX)) {
      try { unlinkSync(join(CACHE_DIR, a.n)); } catch {}
    }
  } catch (e) {
    console.warn("TTS: cache não gravou", e);
  }
}

function splitIntoChunks(text: string, maxLen: number): string[] {
  const chunks: string[] = [];
  const splitRx = /(?<=[.!?])\s+/g;
  const sentences = text.split(splitRx).filter(Boolean);
  let current = "";
  for (const s of sentences) {
    if ((current + " " + s).trim().length <= maxLen) {
      current = (current + " " + s).trim();
    } else {
      if (current) chunks.push(current);
      if (s.length > maxLen) {
        for (let i = 0; i < s.length; i += maxLen) chunks.push(s.slice(i, i + maxLen));
      } else {
        current = s;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function fetchTTSChunk(text: string, apiKey: string, modelo: string): Promise<ArrayBuffer> {
  const resp = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}/stream?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": apiKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({
        text,
        model_id: modelo,
        voice_settings: AJUSTES,
      }),
      signal: AbortSignal.timeout(30000),
    }
  );
  if (!resp.ok) {
    const err = await resp.text();
    console.error("ElevenLabs error:", resp.status, err.substring(0, 200));
    throw new Error(`ElevenLabs error: ${resp.status}`);
  }
  return resp.arrayBuffer();
}

export async function POST(req: NextRequest) {
  try {
    const corpo = (await req.json().catch(() => ({}))) as { text?: string; model?: string };
    const text = String(corpo.text || "").trim();
    if (!text) {
      return Response.json({ error: "Text is required" }, { status: 400 });
    }
    const elevenKey = getKey();
    if (!elevenKey) {
      console.error("TTS: ElevenLabs API key not configured");
      return Response.json({ error: "TTS not configured" }, { status: 500 });
    }

    const modelo = MODELOS.includes(String(corpo.model)) ? String(corpo.model) : MODELOS[0];
    const chave = chaveCache(text, modelo);

    // Frase repetida (saudação, abertura, erro padrão) volta do disco: zero latência.
    const doCache = leCache(chave);
    if (doCache) {
      return new Response(new Uint8Array(doCache), {
        headers: {
          "Content-Type": "audio/mpeg",
          "Content-Length": doCache.byteLength.toString(),
          "x-tts-cache": "hit",
          "x-tts-model": modelo,
        },
      });
    }

    const chunks = splitIntoChunks(text, MAX_CHUNK);

    if (chunks.length === 1) {
      const audioBuffer = await fetchTTSChunk(chunks[0], elevenKey, modelo);
      const bytes = new Uint8Array(audioBuffer);
      gravaCache(chave, bytes);
      return new Response(bytes, {
        headers: {
          "Content-Type": "audio/mpeg",
          "Content-Length": bytes.byteLength.toString(),
          "x-tts-cache": "miss",
          "x-tts-model": modelo,
        },
      });
    }

    // Multiple chunks in parallel, concatenate MP3s
    const buffers = await Promise.all(chunks.map((chunk) => fetchTTSChunk(chunk, elevenKey, modelo)));
    const totalLength = buffers.reduce((sum, b) => sum + b.byteLength, 0);
    const combined = new Uint8Array(totalLength);
    let offset = 0;
    for (const buf of buffers) {
      combined.set(new Uint8Array(buf), offset);
      offset += buf.byteLength;
    }
    gravaCache(chave, combined);

    return new Response(combined, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": combined.byteLength.toString(),
        "x-tts-cache": "miss",
        "x-tts-model": modelo,
      },
    });
  } catch (err: any) {
    console.error("TTS API error:", err);
    return Response.json({ error: err.message }, { status: 500 });
  }
}
