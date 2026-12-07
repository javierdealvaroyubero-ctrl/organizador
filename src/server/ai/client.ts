import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

/**
 * Conexión con la IA (Claude). Todo ocurre en el servidor: la clave nunca llega al navegador.
 * Orden de preferencia:
 * 1. AI_FAKE_URL: servidor falso para las pruebas automáticas.
 * 2. ANTHROPIC_API_KEY: clave propia de Anthropic.
 * 3. En Vercel: AI Gateway de Vercel con el token OIDC del propio proyecto (sin claves que guardar).
 */

export const AI_MODELS = [
  { id: "claude-opus-5-5", gateway: "anthropic/claude-opus-5.5", label: "Claude Opus 5.5 · la mejor calidad (recomendado)" },
  { id: "claude-sonnet-5-5", gateway: "anthropic/claude-sonnet-5.5", label: "Claude Sonnet 5.5 · más rápido y barato" },
  { id: "claude-haiku-5-5", gateway: "anthropic/claude-haiku-5.5", label: "Claude Haiku 5.5 · el más rápido y barato" },
] as const;
export type AiModelId = (typeof AI_MODELS)[number]["id"];

/** Error que se puede enseñar tal cual a la persona usuaria. */
export class AiError extends Error {}

export const AI_ACTIVATION_HELP =
  "La IA todavía no está activada. Para activarla, entra en Vercel → AI Gateway y añade una tarjeta (Vercel regala 5 $ de uso al mes), o añade una clave ANTHROPIC_API_KEY en la configuración del proyecto. Todo lo demás de la app funciona sin IA.";

export type AiConn = { client: Anthropic; model: string; mode: "prueba" | "directo" | "gateway" };

export async function aiConnection(modelId: string = AI_MODELS[0].id): Promise<AiConn> {
  const m = AI_MODELS.find((x) => x.id === modelId) ?? AI_MODELS[0];
  if (process.env.AI_FAKE_URL) {
    return { client: new Anthropic({ apiKey: "prueba", baseURL: process.env.AI_FAKE_URL, maxRetries: 0 }), model: m.id, mode: "prueba" };
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return { client: new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 280_000 }), model: m.id, mode: "directo" };
  }
  if (process.env.VERCEL) {
    try {
      const { getVercelOidcToken } = await import("@vercel/oidc");
      const token = await getVercelOidcToken();
      return { client: new Anthropic({ authToken: token, baseURL: "https://ai-gateway.vercel.sh", maxRetries: 2, timeout: 280_000 }), model: m.gateway, mode: "gateway" };
    } catch (e) {
      console.error("IA: no hay token OIDC", e);
    }
  }
  throw new AiError(AI_ACTIVATION_HELP);
}

/** Traduce un fallo de la IA a una explicación clara (y registra el detalle técnico en el servidor). */
export function explainAiError(e: unknown): string {
  if (e instanceof AiError) return e.message;
  console.error("IA:", e);
  if (e instanceof Anthropic.APIError) {
    const body = JSON.stringify(e.error ?? "") + " " + (e.message ?? "");
    if (e.status === 403 && /verification|credit card|customer/i.test(body)) return AI_ACTIVATION_HELP;
    if (e.status === 401 || e.status === 403) return "La clave de la IA no es válida o no tiene permiso. " + AI_ACTIVATION_HELP;
    if (e.status === 402) return "Se ha agotado el saldo de la IA. Revisa el saldo en Vercel AI Gateway o en tu cuenta de Anthropic.";
    if (e.status === 429) return "Se ha alcanzado el límite de uso de la IA por ahora. Espera un minuto y vuelve a intentarlo.";
    if (e.status === 413) return "El material es demasiado largo para enviarlo de una vez. Elige menos temas o materiales.";
    if (e.status && e.status >= 500) return "La IA está saturada o no responde. Inténtalo de nuevo en unos minutos.";
    return "La IA no ha podido completar la petición. Inténtalo de nuevo.";
  }
  if (e instanceof Anthropic.APIConnectionError) return "No se ha podido conectar con la IA. Revisa la conexión e inténtalo de nuevo.";
  return "La IA no ha podido completar la petición. Inténtalo de nuevo.";
}

function checkStop(stop: string | null | undefined) {
  if (stop === "refusal") throw new AiError("La IA no ha querido responder a esta petición. Prueba a reformularla.");
  if (stop === "max_tokens") throw new AiError("La respuesta era demasiado larga y se ha cortado. Pide menos preguntas o un resumen más corto.");
}

export type AiContent = Anthropic.MessageParam["content"];

/** Respuesta en texto (Markdown). El texto del sistema se guarda en caché para abaratar peticiones repetidas. */
export async function generateText(conn: AiConn, opts: { system: string; content: AiContent; maxTokens?: number }): Promise<string> {
  const res = await conn.client.messages.create({
    model: conn.model,
    max_tokens: opts.maxTokens ?? 8000,
    system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: opts.content }],
  });
  checkStop(res.stop_reason);
  return res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
}

/**
 * Respuesta con estructura fija (validada con Zod). Usa salidas estructuradas; si el proveedor no las admite,
 * pide el JSON en el texto y lo valida igualmente.
 */
export async function generateJSON<T extends z.ZodType>(conn: AiConn, schema: T, opts: { system: string; content: AiContent; maxTokens?: number }): Promise<z.infer<T>> {
  const base = {
    model: conn.model,
    max_tokens: opts.maxTokens ?? 16000,
    system: [{ type: "text" as const, text: opts.system, cache_control: { type: "ephemeral" as const } }],
    messages: [{ role: "user" as const, content: opts.content }],
  };
  try {
    const res = await conn.client.messages.parse({ ...base, output_config: { format: zodOutputFormat(schema) } });
    checkStop(res.stop_reason);
    if (res.parsed_output != null) return res.parsed_output as z.infer<T>;
  } catch (e) {
    if (!(e instanceof Anthropic.BadRequestError)) throw e;
    console.warn("IA: salida estructurada no disponible, se pide JSON en el texto", e.message);
  }
  const { toJSONSchema } = await import("zod");
  const res = await conn.client.messages.create({
    ...base,
    system: [{ type: "text", text: `${opts.system}\n\nResponde ÚNICAMENTE con un objeto JSON válido que cumpla este esquema, sin texto antes ni después:\n${JSON.stringify(toJSONSchema(schema))}` }],
  });
  checkStop(res.stop_reason);
  const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const parsed = schema.safeParse(JSON.parse(json || "null"));
  if (!parsed.success) throw new AiError("La IA ha devuelto una respuesta incompleta. Inténtalo de nuevo.");
  return parsed.data;
}
