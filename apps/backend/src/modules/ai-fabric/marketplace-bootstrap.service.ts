import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { notInArray } from "drizzle-orm";
import { catalogAgentBlueprints } from "@noroset/db";
import { DatabaseService } from "../../database/database.service";
import { bundledSchemasSchema } from "./bundled-schemas";
import { SEED_BLUEPRINTS } from "./seed-blueprints";

/**
 * Idempotent bootstrap of the marketplace catalog. Upserts each canonical
 * blueprint by its unique `slug`, so startup is safe to run repeatedly (and on
 * every deploy) without duplicating rows. Stale rows whose slug is not part of
 * the canonical offering set are removed so the marketplace stays clean.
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

    // Remove stale blueprints no longer part of the canonical offering set.
    // `tenant_memberships.agent_blueprint_id` is ON DELETE RESTRICT, so an
    // already-hired agent may block deletion — log and continue in that case.
    const canonicalSlugs = SEED_BLUEPRINTS.map((b) => b.slug);
    try {
      const deleted = await this.databaseService.db
        .delete(catalogAgentBlueprints)
        .where(notInArray(catalogAgentBlueprints.slug, canonicalSlugs));
      if (deleted.rowCount) {
        this.logger.log(`removed ${deleted.rowCount} stale agent blueprint(s)`);
      }
    } catch (error) {
      this.logger.warn(
        `could not remove stale blueprints (likely referenced by a hired agent): ${
          error instanceof Error ? error.message : error
        }`,
      );
    }

    this.logger.log(`seeded ${SEED_BLUEPRINTS.length} agent blueprints`);
  }
}
