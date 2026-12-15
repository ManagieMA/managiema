export interface JsonFetchResult {
  readonly status: number
  readonly body: unknown
}

export type FetchHandler = (
  input: string | URL | Request,
  init?: RequestInit,
) => JsonFetchResult | Promise<JsonFetchResult>

export function createJsonFetch(handler: FetchHandler): typeof fetch {
  return async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const result = await handler(input, init)
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { 'content-type': 'application/json' },
    })
  }
}

export function requestUrl(input: string | URL | Request): string {
  return typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
}
