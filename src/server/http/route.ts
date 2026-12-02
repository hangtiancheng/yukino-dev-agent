import { defineHandler } from "nitro";
import { getCookie, getRouterParam } from "nitro/h3";

import { requestLocale } from "./i18n";

import { LOCALE_COOKIE } from "@/lib/i18n/config";
import { resolveLocale } from "@/lib/i18n/negotiate";

type ApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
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
  cors?: true | "admin";
}

function isApiMethod(method: string): method is ApiMethod {
  return (
    method === "GET" ||
    method === "POST" ||
    method === "PUT" ||
    method === "PATCH" ||
    method === "DELETE"
  );
}

export function defineApiRoute<const Param extends string = never>(
  methods: ApiMethods<NoInfer<Param>>,
  { params = [], cors }: ApiOptions<Param> = {},
) {
  const allow = [
    ...Object.keys(methods),
    ...(methods.GET ? ["HEAD"] : []),
    "OPTIONS",
  ].join(", ");

  return defineHandler(async (event) => {
    const request = event.req;
    if (cors) {
      event.res.headers.set("Access-Control-Allow-Origin", "*");
      event.res.headers.set("Access-Control-Allow-Methods", allow);
      event.res.headers.set(
        "Access-Control-Allow-Headers",
        cors === "admin"
          ? "Content-Type, Authorization, x-admin-token"
          : "Content-Type",
      );
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { Allow: allow } });
    }

    const method = request.method === "HEAD" ? "GET" : request.method;
    const handler = isApiMethod(method) ? methods[method] : undefined;
    if (!handler) {
      return Response.json(
        { message: "Method Not Allowed", data: null },
        { status: 405, headers: { Allow: allow } },
      );
    }

    const routeParams: Record<string, string> = {};
    for (const name of params) {
      const value = getRouterParam(event, name, { decode: true });
      if (value === undefined) {
        return Response.json(
          { message: "Invalid route parameter", data: null },
          { status: 400 },
        );
      }
      routeParams[name] = value;
    }

    const locale = resolveLocale(
      getCookie(event, LOCALE_COOKIE),
      request.headers.get("accept-language"),
    );
    return requestLocale.run(locale, () => handler(request, routeParams));
  });
}
