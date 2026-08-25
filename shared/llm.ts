import "dotenv/config";

const OLLAMA_URL = process.env.REGGIE_OLLAMA_URL ?? "http://localhost:11434";
const OLLAMA_MODEL = process.env.REGGIE_OLLAMA_MODEL ?? "llama3.1:8b";

export async function complete(system: string, prompt: string, maxTokens = 1024): Promise<string> {
  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
      stream: false,
      options: { num_predict: maxTokens },
    }),
  });
  if (!res.ok) throw new Error(`Ollama request failed: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as { message?: { content?: string } };
  return data.message?.content ?? "";
}
