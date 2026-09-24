import { Global, Module } from '@nestjs/common';
import { DatabaseService } from './database.service';

/**
 * Global so every feature module can inject `DatabaseService` (the Drizzle
 * client over `@noroset/db`) without re-declaring it — this replaces the
 * former `PrismaModule`/`PrismaService` pair.
 */
@Global()
@Module({
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
