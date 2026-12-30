import { z } from "zod";
import { OpportunitiesRepository, queueSignalType } from "./repository";
import type { NowOpportunityFacets, OpportunityDetail, NowOpportunity, NowOpportunityFilters } from "./contracts";
import type { RecordsService } from "../records";
import type { RecommendationsService } from "../recommendations";
import type { SignalsService } from "../signals";
import type { TimelineService } from "../timeline";

export class OpportunitiesService {
  constructor(
    private readonly repository: OpportunitiesRepository,
    private readonly records: RecordsService,
    private readonly signals: SignalsService,
    private readonly recommendations: RecommendationsService,
    private readonly timeline: TimelineService
  ) {}

  async recordCurrentEvaluation(
    input: Parameters<OpportunitiesRepository["recordCurrentEvaluation"]>[0]
  ): Promise<void> {
    await this.repository.recordCurrentEvaluation(input);
  }

  async ensureContribution(input: Parameters<OpportunitiesRepository["ensureContribution"]>[0]): Promise<void> {
    await this.repository.ensureContribution(input);
  }

  async listNow(filters?: NowOpportunityFilters): Promise<NowOpportunity[]> {
    return this.repository.listNow(filters);
  }

  async listNowView(filters?: NowOpportunityFilters): Promise<{ facets: NowOpportunityFacets; opportunities: NowOpportunity[] }> {
    const [opportunities, facets] = await Promise.all([this.repository.listNow(filters), this.repository.listNowFacets()]);
    return { facets, opportunities };
  }

  async findDetail(id: string): Promise<OpportunityDetail | null> {
    const opportunity = await this.repository.findOpportunity(id);
    if (!opportunity) return null;

    const evaluation = await this.repository.findCurrentEvaluation(id);
    const queueType = opportunity.queueState === "now" ? queueSignalType(opportunity.queueReason) : null;
    const [contacts, signals, recommendation, timeline, contributions, queueSignal] = await Promise.all([
      this.records.listOpportunityContacts(id),
      this.signals.listOpportunitySignals(id),
      this.recommendations.findCurrent(id),
      this.timeline.listOpportunityEntries(id),
      evaluation ? this.repository.listEvaluationContributions(evaluation.id) : [],
      queueType ? this.repository.findQueueSignal(id, queueType) : null
    ]);

    const payments = await this.signals.listPaymentNotes(signals);
    const noted = <T extends {id: string}>(entry: T) => payments.has(entry.id) ? {...entry, paymentNote: payments.get(entry.id)!} : entry;
    const citedSignalId = queueType ? queueSignal?.signal_id
      : !recommendation && opportunity.queueState === "none" ? null
      : [...contributions].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0]?.signalId;
    const nextActionSignalId = signals.find(signal => signal.id === citedSignalId)?.id ?? null;
    const start = nextActionSignalId && queueSignal?.starts_at != null
      ? z.iso.datetime({offset: true}).safeParse(queueSignal.starts_at) : null;
    return {
      ...opportunity,
      nextActionSignalId,
      ...(start?.success ? { nextActionMeetingStart: start.data } : {}),
      contacts,
      signals: signals.map(noted),
      evaluation: evaluation
        ? {
            id: evaluation.id,
            score: evaluation.score,
            band: evaluation.band,
            evaluatedAt: evaluation.evaluatedAt,
            failureAt: evaluation.failureAt,
            policyVersion: evaluation.policyVersion,
            status: evaluation.status,
            contributions
          }
        : null,
      recommendation,
      timeline: timeline.map((entry) => noted({ ...entry, payload: JSON.parse(entry.payloadJson) }))
    };
  }
}
