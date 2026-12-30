import { createClient, type VercelKV } from "@vercel/kv";

export const config = { runtime: "edge" };

// 兼容 Vercel Upstash 集成带自定义前缀的环境变量名（如 UPSTASH_KV_INVO_*）
const KV_ENV_KEYS = {
  url: ["KV_REST_API_URL", "UPSTASH_KV_INVO_KV_REST_API_URL"],
  token: ["KV_REST_API_TOKEN", "UPSTASH_KV_INVO_KV_REST_API_TOKEN"],
};

let kvClient: VercelKV | null = null;

const getKv = (): VercelKV | null => {
  if (kvClient) return kvClient;

  const url = KV_ENV_KEYS.url
    .map((key) => process.env[key])
    .find((value): value is string => Boolean(value));
  const token = KV_ENV_KEYS.token
    .map((key) => process.env[key])
    .find((value): value is string => Boolean(value));

  if (!url || !token) return null;

  kvClient = createClient({ url, token });
  return kvClient;
};

export default async function handler(req: Request): Promise<Response> {
  const headers = { "Content-Type": "application/json" };
  try {
    let memoryCount = 0;
    const getCount = async (): Promise<number> => {
      try {
        const client = getKv();
        if (!client) return memoryCount;
        const total = await client.get<number>("invoice_total_count");
        return total ?? memoryCount;
      } catch {
        return memoryCount;
      }
    };
    const addCount = async (delta: number): Promise<number> => {
      try {
        const client = getKv();
        if (!client) {
          memoryCount += delta;
          return memoryCount;
        }
        const current = (await client.get<number>("invoice_total_count")) ?? 0;
        const next = current + delta;
        await client.set("invoice_total_count", next);
        memoryCount = next;
        return next;
      } catch {
        memoryCount += delta;
        return memoryCount;
      }
    };
    if (req.method === "GET") {
      const total = await getCount();
      return new Response(
        JSON.stringify({ success: true, data: { totalCount: total } }),
        { status: 200, headers }
      );
    }
    if (req.method === "POST") {
      const body = await req.json().catch(() => null);
      const count =
        body && typeof body.count === "number" ? (body.count as number) : null;
      if (count === null || count < 0) {
        return new Response(
          JSON.stringify({ success: false, error: "Invalid count" }),
          { status: 400, headers }
        );
      }
      const next = await addCount(count);
      return new Response(
        JSON.stringify({ success: true, data: { totalCount: next } }),
        { status: 200, headers }
      );
    }
    return new Response(
      JSON.stringify({ success: false, error: "Method Not Allowed" }),
      { status: 405, headers }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: "Internal Server Error" }),
      { status: 500, headers }
    );
  }
}
