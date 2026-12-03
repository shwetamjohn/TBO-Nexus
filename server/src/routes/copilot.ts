import { Router } from 'express';
import type { CopilotItineraryDraft, CopilotProposalAction } from '../../../shared/types.js';
import { executeCopilotAction, handleCopilotTurn } from '../copilot/agent.js';

export const copilotRouter = Router();

copilotRouter.post('/copilot/chat', (req, res) => {
  const { message, previousDraft } = req.body as {
    message?: string;
    previousDraft?: CopilotItineraryDraft;
  };

  if (!message?.trim()) {
    res.status(400).json({ error: 'message is required' });
    return;
  }

  const reply = handleCopilotTurn(message.trim(), previousDraft);
  res.json({ reply });
});

copilotRouter.post('/copilot/confirm', (req, res) => {
  const { action } = req.body as { action?: CopilotProposalAction };
  if (!action || !action.type) {
    res.status(400).json({ error: 'action payload is required' });
    return;
  }

  const result = executeCopilotAction(action);
  if (!result.ok) {
    res.status(409).json(result);
    return;
  }
  res.json(result);
});
