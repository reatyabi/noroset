import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marks a route (or an entire controller) as not requiring authentication.
 * Every other route in the app is protected by `JwtAuthGuard` by default —
 * this is the single opt-out mechanism instead of duplicating auth checks.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
