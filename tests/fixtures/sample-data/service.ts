import type { AuditService } from "../../../src/core/features/audit";
import type { TestAuth } from "../../support/test-auth";
import type { DraftsService } from "../../../src/core/features/drafts";
import type { OpportunitiesService } from "../../../src/core/features/opportunities";
import type { RecommendationsService } from "../../../src/core/features/recommendations";
import type { RecordsService } from "../../../src/core/features/records";
import type { SignalsService } from "../../../src/core/features/signals";
import type { TimelineService } from "../../../src/core/features/timeline";
import type { WorkspaceService } from "../../../src/core/features/workspace";
import type { Clock } from "../../../src/core/platform/clock";
import { toIsoString } from "../../../src/core/shared/time";

import { SampleDataRepository } from "./repository";
import { sampleData } from "./sample";
import type { SampleData } from "./schema";

export interface SampleSeedServices {
  audit: AuditService;
  auth: TestAuth;
  drafts: DraftsService;
  opportunities: OpportunitiesService;
  recommendations: RecommendationsService;
  records: RecordsService;
  signals: SignalsService;
  timeline: TimelineService;
  workspace: WorkspaceService;
}

export class SampleDataService {
  constructor(
    private readonly repository: SampleDataRepository,
    private readonly services: SampleSeedServices,
    private readonly clock: Clock
  ) {}

  async seed(data: SampleData = sampleData): Promise<{ version: string; applied: boolean }> {
    if (await this.repository.hasRun(data.version)) {
      return { version: data.version, applied: false };
    }

    await this.services.workspace.ensureWorkspace(data.workspace);
    for (const stage of data.pipelineStages) await this.services.workspace.ensurePipelineStage(stage);
    for (const operator of data.operators) await this.services.auth.ensureOperator(operator);
    for (const company of data.companies) await this.services.records.ensureCompany(company);
    for (const contact of data.contacts) await this.services.records.ensureContact(contact);
    for (const opportunity of data.opportunities) await this.services.records.ensureOpportunity(opportunity);
    for (const association of data.opportunityContacts) {
      await this.services.records.ensureOpportunityContact(association);
    }
    for (const source of data.signalSources) await this.services.signals.ensureSource(source);
    for (const signal of data.signals) await this.services.signals.recordSignal(signal);
    for (const link of data.signalLinks) await this.services.signals.ensureLink(link);
    for (const evaluation of data.evaluations) {
      await this.services.opportunities.recordCurrentEvaluation({
        ...evaluation,
        now: evaluation.evaluatedAt
      });
      for (const contribution of evaluation.contributions) {
        await this.services.opportunities.ensureContribution({
          ...contribution,
          evaluationId: evaluation.id,
          now: evaluation.evaluatedAt
        });
      }
    }
    for (const recommendation of data.recommendations) {
      await this.services.recommendations.ensureRecommendation(recommendation);
      for (const signalId of recommendation.evidenceSignalIds) {
        await this.services.recommendations.ensureEvidence({ recommendationId: recommendation.id, signalId });
      }
    }
    for (const entry of data.timelineEntries) {
      await this.services.timeline.ensureEntry({
        ...entry,
        payloadJson: JSON.stringify(entry.payload)
      });
      for (const record of entry.records) {
        await this.services.timeline.ensureRecord({ timelineEntryId: entry.id, ...record });
      }
    }
    for (const draft of data.drafts) await this.services.drafts.ensureDraft(draft);
    for (const audit of data.auditEntries) {
      await this.services.audit.ensureEntry({ ...audit, detailsJson: JSON.stringify(audit.details) });
    }

    await this.repository.markRun(data.version, toIsoString(this.clock.now()));
    return { version: data.version, applied: true };
  }
}
