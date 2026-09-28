import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { catalogAgentBlueprints } from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { bundledSchemasSchema } from "./bundled-schemas";
import { SEED_BLUEPRINTS } from "./seed-blueprints";

/**
 * Idempotent bootstrap of the marketplace catalog. Upserts each blueprint by
 * its unique `slug`, so startup is safe to run repeatedly (and on every deploy)
 * without duplicating rows.
 */
@Injectable()
export class MarketplaceBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger("MarketplaceBootstrap");

  constructor(private readonly databaseService: DatabaseService) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.seed();
    } catch (error) {
      this.logger.error(
        `failed to seed agent blueprints: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  private async seed(): Promise<void> {
    for (const blueprint of SEED_BLUEPRINTS) {
      const bundledSchemas = bundledSchemasSchema.parse(blueprint.bundledSchemas);
      const jsonb = bundledSchemas as unknown as Record<string, unknown>;
      await this.databaseService.db
        .insert(catalogAgentBlueprints)
        .values({
          slug: blueprint.slug,
          title: blueprint.title,
          category: blueprint.category,
          requiredModules: blueprint.requiredModules,
          bundledSchemas: jsonb,
          baseSystemPrompt: blueprint.baseSystemPrompt,
          allowedTools: blueprint.allowedTools,
          defaultPermissions: blueprint.defaultPermissions,
          version: "1.0.0",
        })
        .onConflictDoUpdate({
          target: catalogAgentBlueprints.slug,
          set: {
            title: blueprint.title,
            category: blueprint.category,
            requiredModules: blueprint.requiredModules,
            bundledSchemas: jsonb,
            baseSystemPrompt: blueprint.baseSystemPrompt,
            allowedTools: blueprint.allowedTools,
            defaultPermissions: blueprint.defaultPermissions,
          },
        });
    }
    this.logger.log(`seeded ${SEED_BLUEPRINTS.length} agent blueprints`);
  }
}
