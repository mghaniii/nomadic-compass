import OpenAI from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletion,
} from "openai/resources/chat/completions";

// 1. Inisialisasi Semua Klien
const groq = new OpenAI({
  apiKey: process.env.GROQ_API_KEY || "",
  baseURL: "https://api.groq.com/openai/v1",
});

const sambanova = new OpenAI({
  apiKey: process.env.SAMBANOVA_API_KEY || "",
  baseURL: "https://api.sambanova.ai/v1",
});

const gemini = new OpenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
});

const nvidia = new OpenAI({
  apiKey: process.env.NVIDIA_NIM_API_KEY || "",
  baseURL: "https://integrate.api.nvidia.com/v1",
});

const edgeOne = new OpenAI({
  apiKey: process.env.MAKERS_MODELS_KEY || "",
  baseURL: "https://ai-gateway.edgeone.link/v1",
});

const cloudflare = new OpenAI({
  apiKey: process.env.CLOUDFLARE_API_TOKEN || "",
  baseURL: `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID || ""}/ai/v1/run`, // ✅ FIX: Tambah /run
});

// 2. Definisi Interface Pool Model
interface ModelTarget {
  client: OpenAI;
  model: string;
  name: string;
}

const MODEL_POOL: ModelTarget[] = [
  { client: groq, model: "llama-3.3-70b-versatile", name: "Groq (Llama 3.3 70B)" },
  { client: sambanova, model: "Meta-Llama-3.3-70B-Instruct", name: "SambaNova (Llama 3.3 70B)" },
  { client: gemini, model: "gemini-2.0-flash", name: "Google Gemini 2.0 Flash" },
  { client: nvidia, model: "meta/llama-3.3-70b-instruct", name: "NVIDIA NIM (Llama 3.3 70B)" },
  { client: edgeOne, model: "deepseek-v3", name: "Tencent EdgeOne" }, // ✅ FIX: Model name
  { client: cloudflare, model: "@cf/meta/llama-3.1-8b-instruct", name: "Cloudflare Workers AI" },
];

// 3. Parameter Input dengan Tipe Resmi OpenAI
export interface GetAiCompletionParams {
  messages: ChatCompletionMessageParam[];
  temperature?: number;
  response_format?: ChatCompletionCreateParamsNonStreaming["response_format"];
}

// 4. Eksekutor Router
export async function getAiCompletionWithFallback({
  messages,
  temperature = 0.4,
  response_format = { type: "json_object" },
}: GetAiCompletionParams): Promise<ChatCompletion> {
  let lastError: unknown = null;

  for (const item of MODEL_POOL) {
    try {
      console.log(`🔄 [AI Router] Mencoba ${item.name}...`);
      
      const completion = await item.client.chat.completions.create({
        model: item.model,
        messages,
        temperature,
        response_format,
      });

      console.log(`✅ [AI Router] Berhasil pakai ${item.name}`);
      return completion;
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.warn(`⚠️ [Failover] ${item.name} gagal: ${errorMessage}`);
      lastError = err;
    }
  }

  const finalErrorMessage = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`Seluruh provider AI gagal merespons. Error: ${finalErrorMessage}`);
}