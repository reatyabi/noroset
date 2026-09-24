import { ForbiddenException } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/current-user.decorator';

/** Guards platform-level actions restricted to the `super_admin` platform role (e.g. managing the global subscription-plan catalogue). */
export function assertPlatformSuperAdmin(user: AuthenticatedUser): void {
  if (user.platformRole !== 'super_admin') {
    throw new ForbiddenException('این عملیات فقط برای مدیر کل پلتفرم مجاز است.');
  }
}
