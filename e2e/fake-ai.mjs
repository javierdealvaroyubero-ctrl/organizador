// Servidor falso compatible con la API de mensajes de Anthropic, para las pruebas automáticas (no gasta nada).
// - Salida estructurada (output_config.format): genera un JSON de ejemplo que cumple el esquema.
// - Herramientas (asistente): si el último mensaje del usuario pide algo reconocible, devuelve la llamada a la herramienta.
// - Resto: texto fijo que cita el primer fragmento.
import http from "node:http";

const NAMED = {
  question: (i) => `Pregunta de prueba ${i + 1}`, title: () => "Prueba generada", concept: (i) => `Concepto ${i + 1}`,
  explanation: () => "Es correcta porque así aparece en tus apuntes [F1].", answer: () => "Respuesta modelo de prueba",
  source: () => "F1", basedOn: () => "F1", statement: (i) => `Enunciado del ejercicio de prueba ${i + 1}`, hint: () => "Pista de prueba",
  solution: () => "Solución paso a paso de prueba", feedback: () => "Bien razonado.", correctAnswer: () => "La respuesta correcta de prueba",
  verdict: () => "parcialmente correcta",
  // Entrenamientos
  start: () => "18:00", sport: () => "Gimnasio", routine: () => "", exercise: (i) => ["Press banca", "Sentadilla", "Ejercicio inventado de prueba"][i],
  name: (i) => `Rutina de prueba ${i + 1}`, details: () => "Calienta 10 minutos y trabaja con buena técnica.",
  advice: () => "Sube el peso cuando completes todas las repeticiones.", summary: () => "Plan equilibrado con descanso entre sesiones intensas.",
};
const INTS = { weekday: (i) => i, durationMin: () => 60, sets: () => 3, repsMin: () => 8, repsMax: () => 12, restSec: () => 90 };
function sample(schema, name = "", i = 0) {
  if (!schema) return null;
  if (schema.anyOf) return sample(schema.anyOf[0], name, i);
  if (schema.enum) return schema.enum[0];
  switch (schema.type) {
    case "object": return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([k, v]) => [k, sample(v, k, i)]));
    case "array":
      if (name === "options") return ["Opción A", "Opción B", "Opción C", "Opción D"];
      if (name === "optionNotes") return ["Correcta: lo dicen tus apuntes.", "Incorrecta.", "Incorrecta.", "Incorrecta."];
      if (name === "mistakes") return ["Un error de prueba"];
      return [0, 1, 2].map((j) => sample(schema.items, name.replace(/s$/, ""), j));
    case "integer": return INTS[name] ? INTS[name](i) : name === "index" ? i : name === "correctIndex" ? 0 : 1;
    case "number": return name === "score" ? 1 : 1;
    case "boolean": return false;
    case "string": return NAMED[name] ? NAMED[name](i) : "Texto de prueba";
    default: return null;
  }
}

function lastUserText(body) {
  const m = [...(body.messages ?? [])].reverse().find((x) => x.role === "user");
  if (!m) return "";
  if (typeof m.content === "string") return m.content;
  return m.content.map((b) => (b.type === "text" ? b.text : b.type === "tool_result" ? "[resultado]" : "")).join(" ");
}

/** ¿El último mensaje trae resultados de herramientas? (entonces toca la respuesta final en texto) */
function afterTool(body) {
  const last = body.messages?.[body.messages.length - 1];
  return !!last && last.role === "user" && Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result");
}

/** Reglas sencillas para el asistente: frase → herramienta. */
function toolCall(body) {
  const tools = new Set((body.tools ?? []).map((t) => t.name));
  const last = body.messages?.[body.messages.length - 1];
  if (!last || last.role !== "user") return null;
  if (Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result")) return null; // tras el resultado: texto
  // Los avisos que añade la app al principio del mensaje no los ha escrito la persona.
  const text = lastUserText(body).replace(/^\[Aviso de la aplicación[^\]]*\]\s*/, "").toLowerCase();
  const rules = [
    [/qué tengo|que tengo|agenda/, "consultar_agenda", () => ({ desde: new Date().toISOString().slice(0, 10), hasta: new Date().toISOString().slice(0, 10) })],
    [/añade una tarea|anade una tarea|apunta/, "crear_tarea", () => ({ titulo: (text.match(/tarea:?\s*(.+)$/)?.[1] ?? "Tarea del asistente").trim() })],
    [/borra la tarea|elimina la tarea/, "eliminar_tarea", () => ({ titulo: (text.match(/tarea:?\s*(.+)$/)?.[1] ?? "").trim() })],
    [/festivo/, "marcar_festivo", () => ({ fecha: text.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? new Date().toISOString().slice(0, 10), nombre: (text.match(/festivo:\s*(.+)$/)?.[1] ?? "Festivo").trim() })],
  ];
  for (const [re, name, input] of rules) if (re.test(text) && tools.has(name)) return { name, input: input() };
  return null;
}

export function startFakeAI(port = 3199) {
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (req.url === "/salud") { res.writeHead(200).end("ok"); return; }
      if (req.method !== "POST" || !req.url.includes("/messages")) { res.writeHead(404).end(); return; }
      const body = JSON.parse(raw || "{}");
      const text = lastUserText(body);
      let content;
      const fmt = body.output_config?.format;
      const call = toolCall(body);
      if (fmt?.schema) content = [{ type: "text", text: JSON.stringify(sample(fmt.schema)) }];
      else if (call) content = [{ type: "text", text: "Voy a hacerlo." }, { type: "tool_use", id: `toolu_${Date.now()}`, name: call.name, input: call.input }];
      else if (afterTool(body)) content = [{ type: "text", text: "Listo (respuesta de prueba)." }];
      else if (/Transcribe/.test(text)) content = [{ type: "text", text: "Apuntes transcritos de prueba: la fotosíntesis transforma la luz en energía química." }];
      else if (/<fragmento/.test(text)) content = [{ type: "text", text: "Respuesta de prueba basada en tu material [F1]." }];
      else content = [{ type: "text", text: "Respuesta de prueba de la IA. No aparece en tu material." }];
      const out = { id: `msg_${Date.now()}`, type: "message", role: "assistant", model: body.model, content, stop_reason: call && !fmt ? "tool_use" : "end_turn", stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } };
      res.writeHead(200, { "content-type": "application/json", "request-id": "req_fake" }).end(JSON.stringify(out));
    });
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 3199);
  startFakeAI(port).then(() => console.log(`IA falsa en http://localhost:${port}`));
}
