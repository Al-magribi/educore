import fs from "fs";
import { fileURLToPath } from "url";

import RouterPublic from "./public/RouterPublic.js";
import RouterAuth from "./auth/index.js";
import RouterCenter from "./center/index.js";
import RouterMain from "./main/index.js";
import RouterMigrasi from "./migration/RouterMigration.js";
import RouterAcademic from "./academic/index.js";
import RouterCbt from "./cbt/index.js";
import RouterAiConfig from "./ai/RouterAiConfig.js";
import RouterMobile from "./mobile/index.js";

// `domain`: nama domain produk yang dilaporkan GET /api/mobile/app-info.
const optionalRouteDefinitions = [
  { basePath: "/api/database", modulePath: "./database/RouterDatabase.js", domain: "database" },
  { basePath: "/api/lms", modulePath: "./lms/index.js", domain: "lms" },
  { basePath: "/api/finance", modulePath: "./finance/index.js", domain: "finance" },
  { basePath: "/api/tahfiz", modulePath: "./tahfiz/index.js", domain: "tahfiz" },
  { basePath: "/api/ai", modulePath: "./ai/RouterAiConfig.js" },
];

const loadOptionalRouter = async ({ basePath, modulePath, domain }) => {
  const filePath = fileURLToPath(new URL(modulePath, import.meta.url));

  if (!fs.existsSync(filePath)) {
    return null;
  }

  const { default: router } = await import(modulePath);
  return { basePath, router, domain };
};

const optionalRoutes = (
  await Promise.all(optionalRouteDefinitions.map(loadOptionalRouter))
).filter(Boolean);

const apiRouteRegistry = [
  { basePath: "/api/public", router: RouterPublic },
  { basePath: "/api/auth", router: RouterAuth },
  { basePath: "/api/center", router: RouterCenter },
  { basePath: "/api/main", router: RouterMain },
  { basePath: "/api/academic", router: RouterAcademic },
  { basePath: "/api/cbt", router: RouterCbt },
  { basePath: "/api/mobile", router: RouterMobile },
  ...optionalRoutes,
  { basePath: "/api", router: RouterMigrasi },
];

// CBT selalu ada; domain lain hanya bila router-nya ikut di produk ini.
const apiDomains = [
  "cbt",
  ...optionalRoutes.map(({ domain }) => domain).filter(Boolean),
];

const registerApiRoutes = (app) => {
  app.locals.apiDomains = apiDomains;
  apiRouteRegistry.forEach(({ basePath, router }) => {
    app.use(basePath, router);
  });
};

export default registerApiRoutes;
