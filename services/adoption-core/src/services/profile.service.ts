import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { AppError, isRecord, isUuid } from "../errors";
import { CacheAdapter } from "../adapters/cache.adapter";
import { AnimalRepository, NewAnimal } from "../repositories/animal.repository";
import { SchemaRepository } from "../repositories/schema.repository";
import { AnimalRecord, AnimalStatus, FieldDefinition } from "../types";

const animalStatuses: AnimalStatus[] = ["AVAILABLE", "PENDING", "ADOPTED"];

export class ProfileService {
  constructor(
    private readonly animals: AnimalRepository,
    private readonly schemas: SchemaRepository,
    private readonly cache: CacheAdapter
  ) {}

  async createAnimal(input: unknown): Promise<AnimalRecord> {
    if (!isRecord(input)) {
      throw new AppError(400, "VALIDATION_FAILED", "Animal profile must be an object");
    }
    const { shelterId, speciesId, name, status, attributes } = input;
    if (
      !isUuid(shelterId) ||
      !isUuid(speciesId) ||
      typeof name !== "string" ||
      name.trim().length === 0 ||
      (status !== undefined && !animalStatuses.includes(status as AnimalStatus))
    ) {
      throw new AppError(400, "VALIDATION_FAILED", "Animal profile fields are invalid");
    }
    const profileAttributes = attributes === undefined ? {} : attributes;
    const definitions = await this.schemas.getDefinitions(speciesId, false);
    this.validateAttributes(profileAttributes, definitions, null);

    const animal: NewAnimal = {
      id: randomUUID(),
      shelterId,
      speciesId,
      name: name.trim(),
      status: (status as AnimalStatus | undefined) ?? "AVAILABLE",
      attributes: profileAttributes
    };
    const created = await this.animals.create(animal);
    await this.cache.invalidateByPrefix("animal-search:");
    return created;
  }

  async updateAnimal(id: string, input: unknown): Promise<AnimalRecord> {
    if (!isUuid(id) || !isRecord(input)) {
      throw new AppError(400, "VALIDATION_FAILED", "Animal ID and update object are required");
    }
    const current = await this.animals.findById(id);
    if (!current) {
      throw new AppError(404, "NOT_FOUND", "Animal was not found");
    }
    const { name, status, attributes } = input;
    if (
      (name !== undefined &&
        (typeof name !== "string" || name.trim().length === 0)) ||
      (status !== undefined && !animalStatuses.includes(status as AnimalStatus))
    ) {
      throw new AppError(400, "VALIDATION_FAILED", "Animal update fields are invalid");
    }
    const mergedAttributes =
      attributes === undefined
        ? current.attributes
        : { ...current.attributes, ...(isRecord(attributes) ? attributes : {}) };
    if (attributes !== undefined && !isRecord(attributes)) {
      throw new AppError(400, "VALIDATION_FAILED", "Attributes must be an object");
    }
    const definitions = await this.schemas.getDefinitions(current.species_id, false);
    this.validateAttributes(mergedAttributes, definitions, current.attributes);
    const updated = await this.animals.update(id, {
      name: typeof name === "string" ? name.trim() : current.name,
      status: (status as AnimalStatus | undefined) ?? current.status,
      attributes: mergedAttributes
    });
    await this.cache.invalidateByPrefix("animal-search:");
    return updated;
  }

  async updateClearance(id: string, input: unknown): Promise<AnimalRecord> {
    if (!isUuid(id) || !isRecord(input) || typeof input.isCleared !== "boolean") {
      throw new AppError(400, "VALIDATION_FAILED", "isCleared must be a boolean");
    }
    const updated = await this.animals.updateClearance(id, input.isCleared);
    if (!updated) {
      throw new AppError(404, "NOT_FOUND", "Animal was not found");
    }
    await this.cache.invalidateByPrefix("animal-search:");
    return updated;
  }

  private validateAttributes(
    value: unknown,
    definitions: FieldDefinition[],
    existing: Record<string, unknown> | null
  ): asserts value is Record<string, unknown> {
    if (!isRecord(value)) {
      throw new AppError(400, "VALIDATION_FAILED", "Attributes must be an object");
    }
    const byKey = new Map(definitions.map((definition) => [definition.key, definition]));

    for (const [key, attribute] of Object.entries(value)) {
      const definition = byKey.get(key);
      if (!definition) {
        throw new AppError(400, "VALIDATION_FAILED", `Unknown attribute: ${key}`);
      }
      if (!definition.active) {
        if (!existing || !Object.hasOwn(existing, key) || !isDeepStrictEqual(existing[key], attribute)) {
          throw new AppError(400, "VALIDATION_FAILED", `Inactive attribute cannot be changed: ${key}`);
        }
        continue;
      }
      if (!this.matchesType(attribute, definition)) {
        throw new AppError(400, "VALIDATION_FAILED", `Attribute has an invalid value: ${key}`);
      }
    }

    for (const definition of definitions) {
      if (
        definition.active &&
        definition.required &&
        !Object.hasOwn(value, definition.key) &&
        existing === null
      ) {
        throw new AppError(
          400,
          "VALIDATION_FAILED",
          `Required attribute is missing: ${definition.key}`
        );
      }
    }
  }

  private matchesType(value: unknown, definition: FieldDefinition): boolean {
    switch (definition.type) {
      case "text":
        return typeof value === "string";
      case "number":
        return typeof value === "number" && Number.isFinite(value);
      case "bool":
        return typeof value === "boolean";
      case "enum":
        return (
          typeof value === "string" &&
          Array.isArray(definition.options) &&
          definition.options.includes(value)
        );
      case "date":
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          return false;
        }
        const parsedDate = new Date(`${value}T00:00:00.000Z`);
        return (
          !Number.isNaN(parsedDate.getTime()) &&
          parsedDate.toISOString().slice(0, 10) === value
        );
    }
  }
}
