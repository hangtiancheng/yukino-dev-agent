import { defineHandler } from "nitro";
import { getCookie, getRouterParam } from "nitro/h3";

import { boundedRequest } from "./body";
import { requestLocale } from "./i18n";

import { LOCALE_COOKIE } from "@/lib/i18n/config";
import { resolveLocale } from "@/lib/i18n/negotiate";

type ApiMethod = "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
type ApiMethods<Param extends string> = Partial<
  Record<
    ApiMethod,
    (
      request: Request,
      params: Record<Param, string>,
    ) => Response | Promise<Response>
  >
>;

interface ApiOptions<Param extends string> {
  params?: readonly Param[];
  maxBodyBytes?: number;
  cors?: true | "admin";
}

function isApiMethod(method: string): method is ApiMethod {
  return (
    method === "GET" ||
    method === "HEAD" ||
    method === "POST" ||
    method === "PUT" ||
    method === "PATCH" ||
    method === "DELETE"
  );
}

export function defineApiRoute<const Param extends string = never>(
  methods: ApiMethods<NoInfer<Param>>,
  { params = [], cors, maxBodyBytes = 2 * 1024 * 1024 }: ApiOptions<Param> = {},
) {
  const allow = [
    ...Object.keys(methods),
    ...(methods.GET && !methods.HEAD ? ["HEAD"] : []),
    "OPTIONS",
  ].join(", ");

  return defineHandler(async (event) => {
    const request = event.req;
    if (cors) {
      for (const headers of [event.res.headers, event.res.errHeaders]) {
        headers.set("Access-Control-Allow-Origin", "*");
        headers.set("Access-Control-Allow-Methods", allow);
        headers.set(
          "Access-Control-Allow-Headers",
          cors === "admin"
            ? "Content-Type, Authorization, x-admin-token"
            : "Content-Type",
        );
      }
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { Allow: allow } });
    }

    const { method } = request;
    const handler = isApiMethod(method)
      ? (methods[method] ?? (method === "HEAD" ? methods.GET : undefined))
      : undefined;
    if (!handler) {
      return Response.json(
        { message: "Method Not Allowed", data: null },
        { status: 405, headers: { Allow: allow } },
      );
    }

    const routeParams: Record<string, string> = {};
    for (const name of params) {
      try {
        const value = getRouterParam(event, name);
        if (value !== undefined) {
          routeParams[name] = decodeURIComponent(value);
          continue;
        }
      } catch {
        // Fall through to the same validation response for invalid escapes.
      }
      return Response.json(
        { message: "Invalid route parameter", data: null },
        { status: 400 },
      );
    }

    const input =
      method === "GET" || method === "HEAD"
        ? request
        : await boundedRequest(request, maxBodyBytes);
    if (input instanceof Response) {
      return input;
    }
    const locale = resolveLocale(
      getCookie(event, LOCALE_COOKIE),
      request.headers.get("accept-language"),
    );
    return requestLocale.run(locale, () => handler(input, routeParams));
  });
}
