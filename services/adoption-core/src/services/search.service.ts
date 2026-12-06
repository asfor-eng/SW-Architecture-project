import { AppError } from "../errors";
import { CacheAdapter } from "../adapters/cache.adapter";
import { AnimalRepository } from "../repositories/animal.repository";
import { SchemaRepository } from "../repositories/schema.repository";
import { AnimalSearchFilters, AnimalSearchResult } from "../types";

export class SearchService {
  constructor(
    private readonly animals: AnimalRepository,
    private readonly schemas: SchemaRepository,
    private readonly cache: CacheAdapter
  ) {}

  async searchAnimals(query: Record<string, unknown>): Promise<AnimalSearchResult> {
    const species = query.species;
    if (species !== undefined && (typeof species !== "string" || species.length === 0)) {
      throw new AppError(400, "VALIDATION_FAILED", "species must be a non-empty string");
    }
    let isCleared: boolean | undefined;
    if (query.is_cleared !== undefined) {
      if (query.is_cleared === "true") isCleared = true;
      else if (query.is_cleared === "false") isCleared = false;
      else throw new AppError(400, "VALIDATION_FAILED", "is_cleared must be true or false");
    }
    const pageValue = query.page === undefined ? "1" : query.page;
    const page = typeof pageValue === "string" ? Number(pageValue) : Number.NaN;
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new AppError(400, "VALIDATION_FAILED", "page must be a positive integer");
    }

    const attributes: Record<string, unknown> = {};
    for (const [key, rawValue] of Object.entries(query)) {
      if (!key.startsWith("attr.")) continue;
      const attributeKey = key.slice(5);
      if (!/^[a-z][a-z0-9_]{0,62}$/.test(attributeKey) || typeof rawValue !== "string") {
        throw new AppError(400, "VALIDATION_FAILED", `Invalid attribute filter: ${key}`);
      }
      attributes[attributeKey] = this.parseFilterValue(rawValue);
    }

    const filters: AnimalSearchFilters = {
      ...(typeof species === "string" ? { species } : {}),
      ...(isCleared === undefined ? {} : { isCleared }),
      attributes,
      page
    };
    const cacheKey = `animal-search:${JSON.stringify(filters)}`;
    const cached = await this.cache.get<AnimalSearchResult>(cacheKey);
    if (cached) {
      return cached;
    }
    if (Object.keys(attributes).length > 0) {
      const filterable = await this.schemas.getFilterableKeys(filters.species);
      for (const key of Object.keys(attributes)) {
        if (!filterable.includes(key)) {
          throw new AppError(400, "VALIDATION_FAILED", `Attribute is not filterable: ${key}`);
        }
      }
    }
    const result = await this.animals.search(filters);
    await this.cache.set(cacheKey, result, 60);
    return result;
  }

  private parseFilterValue(value: string): unknown {
    try {
      return JSON.parse(value) as unknown;
    } catch {
      return value;
    }
  }
}
