import shadcnCatalogJson from "./catalog.json";
import commonTypesJson from "./common_types.json";
import serverToClientJson from "./server_to_client.json";

import type { JsonObject } from "@/server/a2ui/prompt/types";

export const SERVER_TO_CLIENT_SCHEMA = serverToClientJson as JsonObject;
export const COMMON_TYPES_SCHEMA = commonTypesJson as unknown as JsonObject;
export const SHADCN_CATALOG_SCHEMA = shadcnCatalogJson as unknown as JsonObject;
