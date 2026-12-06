import { AppError, isRecord, isUuid } from "../errors";
import { CacheAdapter } from "../adapters/cache.adapter";
import { NewFieldDefinition, SchemaRepository } from "../repositories/schema.repository";
import { FieldDefinition, FieldType } from "../types";

const fieldTypes: FieldType[] = ["text", "number", "bool", "enum", "date"];

export class SchemaService {
  constructor(
    private readonly schemas: SchemaRepository,
    private readonly cache: CacheAdapter
  ) {}

  async listSpecies() {
    return this.schemas.listSpecies();
  }

  async getSpeciesSchema(speciesId: string): Promise<FieldDefinition[]> {
    if (!isUuid(speciesId)) {
      throw new AppError(400, "VALIDATION_FAILED", "Species ID must be a UUID");
    }
    const cacheKey = `species-schema:${speciesId}`;
    const cached = await this.cache.get<FieldDefinition[]>(cacheKey);
    if (cached) {
      return cached;
    }
    if (!(await this.schemas.speciesExists(speciesId))) {
      throw new AppError(404, "NOT_FOUND", "Species was not found");
    }
    const definitions = await this.schemas.getDefinitions(speciesId, true);
    await this.cache.set(cacheKey, definitions, 300);
    return definitions;
  }

  async addCustomField(speciesId: string, input: unknown): Promise<FieldDefinition> {
    if (!isUuid(speciesId)) {
      throw new AppError(400, "VALIDATION_FAILED", "Species ID must be a UUID");
    }
    if (!isRecord(input)) {
      throw new AppError(400, "VALIDATION_FAILED", "Field definition must be an object");
    }
    const { key, label, type, required, options, filterable } = input;
    if (
      typeof key !== "string" ||
      !/^[a-z][a-z0-9_]{0,62}$/.test(key) ||
      typeof label !== "string" ||
      label.trim().length === 0 ||
      typeof type !== "string" ||
      !fieldTypes.includes(type as FieldType) ||
      (required !== undefined && typeof required !== "boolean") ||
      (filterable !== undefined && typeof filterable !== "boolean")
    ) {
      throw new AppError(400, "VALIDATION_FAILED", "Field definition is invalid");
    }
    if (
      type === "enum" &&
      (!Array.isArray(options) ||
        options.length === 0 ||
        options.some((option) => typeof option !== "string"))
    ) {
      throw new AppError(
        400,
        "VALIDATION_FAILED",
        "Enum fields require a non-empty list of string options"
      );
    }
    if (type !== "enum" && options !== undefined && options !== null) {
      throw new AppError(400, "VALIDATION_FAILED", "Only enum fields accept options");
    }
    if (!(await this.schemas.speciesExists(speciesId))) {
      throw new AppError(404, "NOT_FOUND", "Species was not found");
    }

    const field: NewFieldDefinition = {
      speciesId,
      key,
      label: label.trim(),
      type: type as FieldType,
      required: required === true,
      options: type === "enum" ? options : null,
      filterable: filterable === true
    };
    try {
      const created = await this.schemas.addCustomField(field);
      await this.cache.invalidate(`species-schema:${speciesId}`);
      return created;
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505"
      ) {
        throw new AppError(409, "CONFLICT", "A field with this key already exists");
      }
      throw error;
    }
  }
}
