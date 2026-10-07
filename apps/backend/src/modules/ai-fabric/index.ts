/**
 * AI Fabric — Zone 4: agent bootstrapper, dual-mode AI gateway, pgvector RAG,
 * and the self-learning feedback loop.
 *
 * Vertical Slice 9 adds the live LLM gateway (`LlmGatewayService`), tenant LLM
 * configuration (`LlmConfigService`) and the auto-PII redaction layer
 * (`PiiRedactorService`). Spokes consume these directly — never each other.
 */
export { LlmGatewayService } from "./llm-gateway.service";
export type {
  LlmCallInput,
  LlmEndpointConfig,
  LlmFailureReason,
  LlmResult,
  LlmUsage,
} from "./llm-gateway.service";
export { LlmConfigService, SYSTEM_TENANT_SLUG } from "./llm-config.service";
export type {
  LlmProviderConfig,
  LlmProviderInput,
  LlmProviderView,
  LlmRouterConfig,
  LlmRouterInput,
  LlmRouterView,
} from "./llm-config.service";
export { PiiRedactorService, isValidIranianNationalId, DEFAULT_PII_RULES } from "./pii-redactor.service";
export type { PiiCategory } from "./pii-redactor.service";
export { PII_REDACTED_MARKER } from "./pii-redactor.service";
export {
  llmAutofillSchema,
  llmCaseSummarySchema,
  llmColumnSchema,
  llmFlowDefinitionSchema,
  llmFlowStageSchema,
  llmFormFieldsSchema,
  llmObjectSchema,
  llmQueryAnswerSchema,
  llmRcaSchema,
  llmReportDraftSchema,
  llmTableDefinitionSchema,
  safeParse,
} from "./llm-contracts";

