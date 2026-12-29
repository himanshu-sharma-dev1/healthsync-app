// Only controlled workflow names, the role, and aggregate demo counts are sent.
// The provider cannot see appointment IDs, contact data, free text or any write tools.
export const model = 'gemini-3.5-flash-lite';
export function geminiPlanner(key) {
  if (!key) return null;
  return async ({ step, role, focus, allowed, totals }, reportUsage) => {
    const planning = step === 'plan';
    const name = planning ? 'inspect_queues' : 'prioritize_results';
    const option = { type: 'STRING', enum: allowed };
    const parameters = planning
      ? { type: 'OBJECT', properties: { checks: { type: 'ARRAY', items: option } }, required: ['checks'] }
      : {
          type: 'OBJECT',
          properties: { first: { type: 'STRING', enum: Object.keys(totals) }, also: option },
          required: ['first', 'also'],
        };
    const tool = {
      name,
      parameters,
      description: planning
        ? 'Pick up to three distinct read-only operations queues to inspect for this request.'
        : 'Put one inspected queue first using the observed counts. Also request one additional relevant queue, preferably one not yet read.',
    };
    const prompt = [
      'This is a fictional software demonstration for adult staff. Organize administrative work only. No clinical decisions or advice.',
      'Workspace: ' + role + '. Operator focus: ' + focus + '.',
      'Select the most useful operational work, starting with non-empty queues when known. Use only the provided tool.',
      'Counts of pending tasks from read-only checks: ' + JSON.stringify(totals),
    ].join(' ');
    const result = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(7000),
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          tools: [{ functionDeclarations: [tool] }],
          toolConfig: { functionCallingConfig: { mode: 'ANY', allowedFunctionNames: [name] } },
          generationConfig: { maxOutputTokens: 512 },
        }),
      },
    );
    if (!result.ok) throw new Error('Planner unavailable');
    const content = await result.json();
    reportUsage?.(content.usageMetadata);
    const call = content.candidates?.[0]?.content?.parts?.find((p) => p.functionCall)?.functionCall;
    if (call?.name !== name) throw new Error('Missing planner step');
    return call.args;
  };
}
