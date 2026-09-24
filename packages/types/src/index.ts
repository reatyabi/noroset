export enum TenantStatus {
  Active = "active",
  Suspended = "suspended",
}

export interface TenantContext {
  tenantId: string;
  userId: string;
}

export interface ApiResponse<T> {
  data: T;
  requestId: string;
}
