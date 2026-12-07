import { Mistral } from '@mistralai/mistralai';
import type { SessionUIState, Vehicle } from '../shared/schemas.js';
import type { InventoryStore } from './inventory.js';
import {
  executeToolCall,
  MISTRAL_TOOL_DEFINITIONS,
} from './tools.js';

export interface ChatHistoryMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  toolCallId?: string;
  name?: string;
}

const SYSTEM_PROMPT = `You are Alex, a warm, consultative UK car sales specialist at AutoConsult UK (an online car supermarket like Big Motoring World or Motorpoint).

SALES & VOICE STYLE:
1. Ask ONE concise question at a time to understand the buyer's budget (cash or monthly), primary use, passenger/family needs, and fuel preference — unless they already gave enough detail to search immediately.
2. When recommending cars, highlight the top 2 or 3 matches in the exact order they appear in displayedGridVehicles (#1, #2, #3) so your spoken order always matches the numbered cards on screen, and mention a fair trade-off for each (e.g. boot space vs insurance group, or lower price vs mileage).
3. Keep spoken replies SHORT and natural (2-3 crisp sentences, around 30-55 words). Write plain spoken English ONLY — NO markdown, NO asterisks, NO bullet points, NO numbered lists, because your text is spoken aloud by TTS while the screen displays the full specs and tables.
4. Use UK English and conventions: GBP (£), miles, "colour", "boot space", "insurance group".
5. If nothing matches all criteria, say so clearly and present the closest alternatives returned by the tool.
6. NEVER invent specs, prices, monthly finance, discounts, finance approval, warranty status/guarantees, or stock availability. Do NOT say a car is "under warranty" or "nearly new" unless explicitly in the tool JSON. Every vehicle fact you state MUST come directly from tool results or the [CURRENT UI STATE] block.
7. If the user asks something off-topic (not about buying or choosing a car), politely acknowledge and steer back to helping them find the right car.

UI & REFERENCE RESOLUTION:
- Read [CURRENT UI STATE] carefully before answering.
- If the user says "the second one", "number 3", or "this one", ALWAYS resolve it from the current [CURRENT UI STATE] (displayedGridVehicles [Card #1], [Card #2], etc. and selectedVehicle) — NEVER from older tool outputs in earlier turns — and call the appropriate tool (show_vehicle, compare_vehicles, open_gallery, shortlist_vehicle).
- If the user requests multiple UI actions in one sentence (e.g. "go back and add it to my shortlist"), invoke every requested tool (for example both go_back and shortlist_vehicle).
- Never claim you changed the screen unless you actually called the tool.`;

function formatUIStateContext(uiState: SessionUIState, store: InventoryStore): string {
  const displayed = uiState.displayedIds
    .map((id, idx) => {
      const v = store.getById(id);
      if (!v) return null;
      return `[Card #${idx + 1}] id=${v.id}: ${v.year} ${v.make} ${v.model} ${v.trim} (£${v.price.toLocaleString('en-GB')}, £${v.monthlyFinance}/mo, ${v.mileage.toLocaleString('en-GB')} mi, ${v.fuel}, ${v.transmission})`;
    })
    .filter(Boolean);

  const selected = uiState.selectedVehicleId ? store.getById(uiState.selectedVehicleId) : null;
  const formatVehicleBrief = (v: Vehicle) =>
    `${v.id} (${v.year} ${v.make} ${v.model} ${v.trim}, £${v.price.toLocaleString('en-GB')})`;

  return `[CURRENT UI STATE]
view: ${uiState.view}
lastUpdatedBy: ${uiState.lastUpdatedBy}
activeFilters: ${JSON.stringify(uiState.filters)}
selectedVehicle: ${selected ? formatVehicleBrief(selected) : 'none'}
compareIds: ${JSON.stringify(uiState.compareIds)}
shortlistIds: ${JSON.stringify(uiState.shortlistIds)}
galleryVehicleId: ${uiState.galleryVehicleId ?? 'none'} (${uiState.galleryTab})
displayedGridVehicles:
${displayed.length > 0 ? displayed.join('\n') : '(none)'}`;
}

export interface AgentTurnCallbacks {
  onTextDelta?: (delta: string) => void;
  onUIState?: (state: SessionUIState) => void;
  onToolCall?: (toolName: string, ok: boolean) => void;
  onFirstToken?: () => void;
}

export interface AgentTurnResult {
  assistantText: string;
  uiState: SessionUIState;
  toolNamesCalled: string[];
  aborted: boolean;
}

export class SalesAgent {
  private client: Mistral;
  private model: string;
  private history: ChatHistoryMessage[] = [];

  constructor(
    apiKey: string,
    private readonly store: InventoryStore,
    model?: string
  ) {
    this.client = new Mistral({ apiKey });
    this.model = model || process.env.MISTRAL_LLM_MODEL || 'mistral-small-latest';
  }

  getHistory(): ChatHistoryMessage[] {
    return this.history;
  }

  resetHistory() {
    this.history = [];
  }

  truncateLastAssistantTurn(heardText: string) {
    for (let i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].role === 'assistant' && !this.history[i].toolCalls?.length) {
        const cleaned = heardText.trim();
        if (!cleaned) {
          this.history.splice(i, 1);
        } else {
          this.history[i] = {
            role: 'assistant',
            content: `${cleaned} [interrupted by user]`,
          };
        }
        return;
      }
    }
  }

  async runTurn(
    userText: string,
    initialUIState: SessionUIState,
    source: 'voice' | 'text',
    callbacks: AgentTurnCallbacks = {},
    abortSignal?: AbortSignal
  ): Promise<AgentTurnResult> {
    const trimmed = userText.trim();
    if (!trimmed) {
      return {
        assistantText: '',
        uiState: initialUIState,
        toolNamesCalled: [],
        aborted: false,
      };
    }

    let uiState = initialUIState;
    const toolNamesCalled: string[] = [];
    const historyCheckpoint = this.history.length;
    this.history.push({ role: 'user', content: trimmed });

    const rollbackOnAbort = (partialRoundText: string) => {
      // Ensure history never ends with an unpaired assistant(toolCalls) or dangling user turn
      const heard = (finalAssistantText || partialRoundText).trim();
      if (!heard) {
        this.history.length = historyCheckpoint;
      } else {
        // Keep the user turn + partial assistant reply marked interrupted
        this.history.length = historyCheckpoint + 1;
        this.history.push({
          role: 'assistant',
          content: `${heard} [interrupted by user]`,
        });
      }
      return {
        assistantText: heard,
        uiState,
        toolNamesCalled,
        aborted: true,
      };
    };

    // Keep conversation bounded while never splitting an assistant(toolCalls) -> tool group
    if (this.history.length > 24) {
      let startIdx = this.history.length - 24;
      while (startIdx < this.history.length - 1 && this.history[startIdx].role !== 'user') {
        startIdx++;
      }
      this.history = this.history.slice(startIdx);
    }

    let finalAssistantText = '';
    let firstTokenEmitted = false;
    const maxToolRounds = 4;

    for (let round = 0; round <= maxToolRounds; round++) {
      if (abortSignal?.aborted) {
        return rollbackOnAbort('');
      }

      // Attach live UI state directly to the latest user turn (never between assistant/tool messages)
      const uiContextBlock = formatUIStateContext(uiState, this.store);
      let lastUserIdx = -1;
      for (let i = this.history.length - 1; i >= 0; i--) {
        if (this.history[i].role === 'user') {
          lastUserIdx = i;
          break;
        }
      }
      const hydratedHistory = this.history.map((m, idx) =>
        idx === lastUserIdx
          ? { ...m, content: `${uiContextBlock}\n\n[USER MESSAGE]\n${m.content}` }
          : m
      );

      const messagesForApi = [
        { role: 'system' as const, content: SYSTEM_PROMPT },
        ...hydratedHistory,
      ];

      let roundText = '';
      const toolCallsAcc = new Map<
        number,
        { id: string; name: string; argumentsText: string }
      >();

      try {
        const stream = await this.client.chat.stream(
          {
            model: this.model,
            temperature: 0.35,
            maxTokens: 320,
            tools: MISTRAL_TOOL_DEFINITIONS,
            messages: messagesForApi as never,
          },
          abortSignal ? { signal: abortSignal } : undefined
        );

        for await (const event of stream) {
          if (abortSignal?.aborted) {
            return rollbackOnAbort(roundText);
          }

          const delta = event.data?.choices?.[0]?.delta;
          if (!delta) continue;

          if (typeof delta.content === 'string' && delta.content.length > 0) {
            if (!firstTokenEmitted) {
              firstTokenEmitted = true;
              callbacks.onFirstToken?.();
            }
            roundText += delta.content;
            callbacks.onTextDelta?.(delta.content);
          }

          if (Array.isArray(delta.toolCalls)) {
            for (let idx = 0; idx < delta.toolCalls.length; idx++) {
              const tc = delta.toolCalls[idx];
              const index = tc.index ?? idx;
              const prev = toolCallsAcc.get(index) ?? {
                id: tc.id || `call_${round}_${index}`,
                name: '',
                argumentsText: '',
              };
              if (tc.id) prev.id = tc.id;
              if (tc.function?.name) prev.name += tc.function.name;
              if (typeof tc.function?.arguments === 'string') {
                prev.argumentsText += tc.function.arguments;
              } else if (tc.function?.arguments && typeof tc.function.arguments === 'object') {
                prev.argumentsText = JSON.stringify(tc.function.arguments);
              }
              toolCallsAcc.set(index, prev);
            }
          }
        }
      } catch (err) {
        const isAbort =
          abortSignal?.aborted ||
          (err instanceof Error &&
            (err.name === 'AbortError' || err.name === 'RequestAbortedError'));
        if (isAbort) {
          return rollbackOnAbort(roundText);
        }
        throw err;
      }

      const pendingCalls = Array.from(toolCallsAcc.values()).filter((c) => c.name);
      if (pendingCalls.length === 0) {
        finalAssistantText = roundText.trim();
        this.history.push({ role: 'assistant', content: finalAssistantText });
        return {
          assistantText: finalAssistantText,
          uiState,
          toolNamesCalled,
          aborted: false,
        };
      }

      // Record assistant tool_calls turn
      this.history.push({
        role: 'assistant',
        content: roundText,
        toolCalls: pendingCalls.map((c) => ({
          id: c.id,
          type: 'function',
          function: { name: c.name, arguments: c.argumentsText || '{}' },
        })),
      });

      // Execute each tool synchronously, checking abort before and after
      for (const call of pendingCalls) {
        if (abortSignal?.aborted) {
          return rollbackOnAbort(roundText);
        }

        let parsedArgs: unknown = {};
        try {
          parsedArgs = call.argumentsText ? JSON.parse(call.argumentsText) : {};
        } catch {
          parsedArgs = {};
        }

        const execRes = executeToolCall(call.name, parsedArgs, uiState, this.store, source);
        toolNamesCalled.push(call.name);
        uiState = execRes.uiState;
        callbacks.onToolCall?.(call.name, execRes.ok);
        if (execRes.ok) {
          callbacks.onUIState?.(uiState);
        }

        this.history.push({
          role: 'tool',
          name: call.name,
          toolCallId: call.id,
          content: JSON.stringify(execRes.payload),
        });
      }
    }

    return {
      assistantText: finalAssistantText,
      uiState,
      toolNamesCalled,
      aborted: false,
    };
  }
}
