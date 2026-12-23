import type {OwnKeyOptions} from '../../../base/modules/agent-door/index.ts';

/**
 * What a key gives that the owner makes on /agents/keys. "Look only" reads the company's sales records. "Look and work"
 * adds the routine work; company policy decides which of it waits for the owner, and a first letter always does.
 * Left out: the private capture address, publishing a form on the website, and starting or stopping a workflow.
 */
export const ownKeys: OwnKeyOptions = {
  look: ['records:read','signals:read','prospects:read','drafts:read','handoffs:read','meetings:read','operations:read','sources:read',
    'stops:read','risks:read','briefs:read','reports:read','forecasts:read','forms:read','forms:submissions','workflows:read','events:read'],
  work: ['records:write','prospects:write','drafts:write','handoffs:write','graph:write','outreach:continue','outreach:send','stops:write',
    'pipelines:write','reports:write','forecasts:write','costs:write','forms:write','workflows:preview','workflows:write'],
};
