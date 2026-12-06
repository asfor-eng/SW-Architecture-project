import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const servicesRoot = path.join(root, "services");
const violations = [];

async function collectTypeScript(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectTypeScript(fullPath)));
    else if (entry.isFile() && entry.name.endsWith(".ts")) files.push(fullPath);
  }
  return files;
}

function importSources(source) {
  const imports = [];
  const declarationPattern =
    /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\sfrom\s*)?["']([^"']+)["']/g;
  const dynamicPattern = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
  const requirePattern = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;

  for (const pattern of [declarationPattern, dynamicPattern, requirePattern]) {
    for (const match of source.matchAll(pattern)) imports.push(match[1]);
  }
  return imports;
}

function isForbiddenInfrastructure(moduleName) {
  return (
    /^(?:pg|redis|ioredis|bullmq|minio)(?:\/|$)/i.test(moduleName) ||
    /^@aws-sdk\//i.test(moduleName)
  );
}

function referencedSchemas(sql) {
  return new Set(
    ["core", "medical", "rescue"].filter((schema) =>
      new RegExp(`\\b${schema}\\s*\\.`, "i").test(sql)
    )
  );
}

const serviceEntries = await readdir(servicesRoot, { withFileTypes: true });
for (const serviceEntry of serviceEntries) {
  if (!serviceEntry.isDirectory()) continue;
  const serviceName = serviceEntry.name;
  const serviceRoot = path.join(servicesRoot, serviceName);
  const sourceRoot = path.join(serviceRoot, "src");
  let files;
  try {
    files = await collectTypeScript(sourceRoot);
  } catch (error) {
    if (error?.code === "ENOENT") continue;
    throw error;
  }

  for (const file of files) {
    const source = await readFile(file, "utf8");
    const relativePath = path.relative(root, file);
    const normalizedPath = relativePath.split(path.sep).join("/");
    const controller = /\/src\/controllers\//.test(`/${normalizedPath}`);
    const serviceLayer = /\/src\/services\//.test(`/${normalizedPath}`);
    const repository = /\/src\/repositories\//.test(`/${normalizedPath}`);

    if (serviceName !== "medical-records") {
      if (/\bmedical\s*\./i.test(source)) {
        violations.push(`${relativePath}: references the medical SQL schema`);
      }
      if (/\bmedical_user\b/i.test(source)) {
        violations.push(`${relativePath}: references medical_user`);
      }
    }

    for (const moduleName of importSources(source)) {
      if (controller && isForbiddenInfrastructure(moduleName)) {
        violations.push(`${relativePath}: controller imports forbidden module "${moduleName}"`);
      }
      if (
        controller &&
        /(?:^|\/)(?:repositories|adapters)(?:\/|$)/i.test(moduleName)
      ) {
        violations.push(`${relativePath}: controller imports repository/adapter "${moduleName}"`);
      }
      if (serviceLayer && isForbiddenInfrastructure(moduleName)) {
        violations.push(`${relativePath}: service imports forbidden module "${moduleName}"`);
      }
    }

    if (repository) {
      const literals = source.matchAll(/`([^`]*)`|"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/gs);
      for (const literal of literals) {
        const sql = literal[1] ?? literal[2] ?? literal[3] ?? "";
        if (!/\bJOIN\b/i.test(sql)) continue;
        const schemas = referencedSchemas(sql);
        if (schemas.size > 1) {
          violations.push(
            `${relativePath}: SQL JOIN references multiple schemas (${[...schemas].join(", ")})`
          );
        }
      }
    }
  }
}

if (violations.length > 0) {
  console.error("Architecture conformance failed:");
  for (const violation of violations) console.error(`- ${violation}`);
  process.exitCode = 1;
} else {
  console.log("Architecture conformance passed: service layers and schema boundaries are clean.");
}
