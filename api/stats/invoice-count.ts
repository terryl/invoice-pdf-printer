import { createClient, type VercelKV } from "@vercel/kv";

export const config = { runtime: "edge" };

let kvClient: VercelKV | null = null;
let lastKvError = "";

const resolveKvConfig = () => {
  const url =
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_KV_INVO_KV_REST_API_URL;
  const token =
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_KV_INVO_KV_REST_API_TOKEN;
  return { url, token };
};

const getKv = (): VercelKV | null => {
  if (kvClient) return kvClient;

  // 显式读取，确保 Edge Runtime 构建时可正确注入环境变量
  const { url, token } = resolveKvConfig();
  if (!url || !token) return null;

  kvClient = createClient({ url, token });
  return kvClient;
};

export default async function handler(req: Request): Promise<Response> {
  const headers = { "Content-Type": "application/json" };
  try {
    const debug = new URL(req.url).searchParams.get("debug") === "1";
    let memoryCount = 0;
    let lastQueryOk = false;
    const getCount = async (): Promise<number> => {
      try {
        const client = getKv();
        if (!client) {
          lastKvError = "missing KV env";
          return memoryCount;
        }
        const total = await client.get<number>("invoice_total_count");
        lastQueryOk = true;
        return total ?? memoryCount;
      } catch (err: any) {
        lastKvError = err?.message || String(err);
        return memoryCount;
      }
    };
    const addCount = async (delta: number): Promise<number> => {
      try {
        const client = getKv();
        if (!client) {
          lastKvError = "missing KV env";
          memoryCount += delta;
          return memoryCount;
        }
        const current = (await client.get<number>("invoice_total_count")) ?? 0;
        const next = current + delta;
        await client.set("invoice_total_count", next);
        lastQueryOk = true;
        memoryCount = next;
        return next;
      } catch (err: any) {
        lastKvError = err?.message || String(err);
        memoryCount += delta;
        return memoryCount;
      }
    };
    if (req.method === "GET") {
      const total = await getCount();
      const data: any = { totalCount: total };
      if (debug) {
        const { url, token } = resolveKvConfig();
        data.debug = {
          has_KV_REST_API_URL: Boolean(process.env.KV_REST_API_URL),
          has_KV_REST_API_TOKEN: Boolean(process.env.KV_REST_API_TOKEN),
          has_prefixed_url: Boolean(
            process.env.UPSTASH_KV_INVO_KV_REST_API_URL
          ),
          has_prefixed_token: Boolean(
            process.env.UPSTASH_KV_INVO_KV_REST_API_TOKEN
          ),
          envKeys: Object.keys(process.env).filter((key) =>
            /KV|UPSTASH|REDIS/i.test(key)
          ),
          urlHost: url ? new URL(url).host : null,
          tokenLength: token?.length ?? 0,
          ok: lastQueryOk,
          error: lastKvError,
        };
      }
      return new Response(JSON.stringify({ success: true, data }), {
        status: 200,
        headers,
      });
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
